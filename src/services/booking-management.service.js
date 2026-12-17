const Booking = require("../models/booking.model");
const ApiError = require("../utils/ApiError");
const Payment = require("../models/payment.model");

const confirmBooking = async (bookingId, actorId, note = "Booking confirmed by admin") => {
    const updated = await Booking.findOneAndUpdate(
        { _id: bookingId, status: "pending", assignedTo: null },
        {
            $set: { status: "confirmed" },
            $push: { statusHistory: { status: "confirmed", message: note, changedBy: actorId, changedAt: new Date() } },
        },
        { new: true, runValidators: true },
    );
    if (updated) return updated;
    const booking = await Booking.findById(bookingId).select("status");
    if (!booking) throw new ApiError(404, "Booking not found");
    throw new ApiError(409, `Only pending bookings can be confirmed. Current status: ${booking.status}`);
};

const requireReason = (reason, action) => {
    if (typeof reason !== "string" || reason.trim().length < 5 || reason.trim().length > 500) {
        throw new ApiError(400, `${action} reason must contain 5–500 characters`);
    }
    return reason.trim();
};

const cancelBooking = async (bookingId, actorId, reason) => {
    const note = requireReason(reason, "Cancellation");
    const booking = await Booking.findById(bookingId).select("status assignedTo assignments paidamount");
    if (!booking) throw new ApiError(404, "Booking not found");
    if (!["pending", "confirmed", "assigned"].includes(booking.status)) {
        throw new ApiError(409, `Only pending, confirmed, or unaccepted assigned bookings can be cancelled. Current status: ${booking.status}`);
    }
    if (booking.status === "assigned") {
        const activeAssignment = booking.assignments.find((entry) => String(entry.employee) === String(booking.assignedTo) && entry.response === "accepted");
        if (activeAssignment) throw new ApiError(409, "An employee has accepted this booking; it cannot be cancelled after work is accepted");
    }

    const [hasPayment, hasPaidBalance] = await Promise.all([
        Payment.exists({ booking: bookingId }),
        Promise.resolve(Number(booking.paidamount || 0) > 0),
    ]);
    if (hasPayment || hasPaidBalance) throw new ApiError(409, "This booking has recorded payment. Reconcile the payment before cancellation; refunds are not supported by this API.");

    const now = new Date();
    const update = {
        $set: { status: "cancelled" },
        $push: { statusHistory: { status: "cancelled", message: note, changedBy: actorId, changedAt: now } },
    };
    const options = { new: true, runValidators: true };
    if (booking.status === "assigned") {
        update.$set.assignedTo = null;
        update.$set["assignments.$[assignment].response"] = "cancelled";
        update.$set["assignments.$[assignment].responseReason"] = note;
        update.$set["assignments.$[assignment].respondedAt"] = now;
        options.arrayFilters = [{ "assignment.employee": booking.assignedTo, "assignment.response": "pending" }];
    }
    const updated = await Booking.findOneAndUpdate(
        { _id: bookingId, status: booking.status, paidamount: { $in: [0, null] } },
        update,
        options,
    );
    if (!updated) throw new ApiError(409, "Booking or payment state changed. Reload and retry cancellation.");
    return updated;
};

const closeBooking = async (bookingId, actorId, reason) => {
    const note = requireReason(reason, "Closure");
    const booking = await Booking.findById(bookingId).select("status amount paidamount paymentStatus priceFinalized");
    if (!booking) throw new ApiError(404, "Booking not found");
    if (booking.status !== "completed") throw new ApiError(409, `Only completed bookings can be closed. Current status: ${booking.status}`);
    if (!booking.priceFinalized) throw new ApiError(409, "Finalize the booking price before closing it");

    const amount = Number(booking.amount || 0);
    const paid = Number(booking.paidamount || 0);
    const paymentRows = await Payment.aggregate([
        { $match: { booking: booking._id } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const paymentTotal = Number(paymentRows[0]?.total || 0);
    if (paid + 0.009 < amount || (amount > 0 && booking.paymentStatus !== "paid") || (paymentTotal > 0 && Math.abs(paymentTotal - paid) > 0.009)) {
        throw new ApiError(409, "Booking cannot be closed until its full balance is recorded and payment records match the paid amount");
    }

    const updated = await Booking.findOneAndUpdate(
        { _id: bookingId, status: "completed", priceFinalized: true, paidamount: paid },
        { $set: { status: "closed", paymentStatus: "paid" }, $push: { statusHistory: { status: "closed", message: note, changedBy: actorId, changedAt: new Date() } } },
        { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Booking changed while it was being closed. Reload and retry.");
    return updated;
};

module.exports = { confirmBooking, cancelBooking, closeBooking };
