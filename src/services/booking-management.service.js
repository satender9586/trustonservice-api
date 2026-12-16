const Booking = require("../models/booking.model");
const ApiError = require("../utils/ApiError");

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

module.exports = { confirmBooking };
