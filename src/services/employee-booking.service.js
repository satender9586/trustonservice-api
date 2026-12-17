const Booking = require("../models/booking.model");
const Customer = require("../models/customer.model");
const Service = require("../models/service.model");
const Payment = require("../models/payment.model");
const { recordEmployeeStat } = require("./employee-stats.service");
const Employee = require("../models/employee.model");
const Review = require("../models/review.model");
const Attendance = require("../models/attendance.model");

const businessTimeZone = require("../config/env").parseEnv().businessTimeZone;
const businessDateKey = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: businessTimeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const ApiError = require("../utils/ApiError");

const populateJob = (query) => query
    .populate({ path: "customer", select: "firstName lastname phone email employeeFeedback complaints reviews", populate: { path: "employeeFeedback.employee", select: "firstname lastname" } })
    .populate("category", "categoryname")
    .populate("service", "servicename warrantyDays")
    .populate("assignedTo", "firstname lastname phone")
    .populate("assignments.employee", "firstname lastname phone")
    .populate("assignments.assignedBy", "firstname lastname")
    .populate("statusHistory.changedBy", "firstname lastname role")
    .populate("additionalItems.addedBy", "firstname lastname role")
    .populate("priceFinalizedBy", "firstname lastname")
    .populate("lead", "firstname lastname email phone status")
    .populate("complaints", "complaintNumber subject status priority createdAt assignedTo")
    .populate("customerReview", "rating title message status businessResponse createdAt");

const getEmployeeJobs = async (employeeId, status) => {
    const filter = { assignedTo: employeeId };
    if (status) filter.status = status;
    return populateJob(Booking.find(filter).sort({ scheduleAt: 1 }));
};

const getEmployeeHome = async (employeeId) => {
    const profile = await Employee.findOne({ user: employeeId }).select("employeeCode availability employmentStatus stats");
    if (!profile) throw new ApiError(404, "Employee profile not found");
    const now = new Date();
    const [jobs, upcomingCount, activeCount, completedCount, reviewStats, attendance] = await Promise.all([
        populateJob(Booking.find({ assignedTo: employeeId, status: { $in: ["assigned", "accepted", "on_the_way", "inprogress"] } }).sort({ scheduleAt: 1 }).limit(10)),
        Booking.countDocuments({ assignedTo: employeeId, scheduleAt: { $gte: now }, status: { $in: ["assigned", "accepted"] } }),
        Booking.countDocuments({ assignedTo: employeeId, status: { $in: ["accepted", "on_the_way", "inprogress"] } }),
        Booking.countDocuments({ "assignments.employee": employeeId, status: "completed" }),
        Review.aggregate([{ $match: { employee: employeeId, status: "approved" } }, { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } }]),
        Attendance.findOne({ employee: profile._id, dateKey: businessDateKey(now) }),
    ]);
    return { employee: profile, jobs, counts: { upcoming: upcomingCount, active: activeCount, completed: completedCount, approvedReviewCount: reviewStats[0]?.reviewCount ?? 0, averageRating: reviewStats[0]?.averageRating ? Math.round(reviewStats[0].averageRating * 100) / 100 : null }, attendanceToday: attendance };
};

const getEmployeeJob = async (bookingId, employeeId) => {
    const booking = await populateJob(Booking.findOne({ _id: bookingId, assignedTo: employeeId }));
    if (!booking) throw new ApiError(404, "Assigned booking not found");
    booking.set("payments", await Payment.find({ booking: booking._id }).populate("collectedBy", "firstname lastname").sort({ createdAt: 1 }), { strict: false });
    return booking;
};

const acceptEmployeeJob = async (bookingId, employeeId) => {
    const profile = await Employee.findOne({ user: employeeId }).select("employmentStatus availability");
    if (!profile || profile.employmentStatus !== "active" || profile.availability === "offline") throw new ApiError(409, "An active employee marked available or busy is required to accept this booking");
    const now = new Date();
    const job = await Booking.findOneAndUpdate(
        { _id: bookingId, assignedTo: employeeId, status: "assigned", assignments: { $elemMatch: { employee: employeeId, response: "pending" } } },
        {
            $set: { status: "accepted", "assignments.$[assignment].response": "accepted", "assignments.$[assignment].respondedAt": now },
            $push: { statusHistory: { status: "accepted", message: "Employee accepted the booking", changedBy: employeeId, changedAt: now } },
        },
        { new: true, runValidators: true, arrayFilters: [{ "assignment.employee": employeeId, "assignment.response": "pending" }] },
    );
    if (!job) throw new ApiError(409, "This booking is not awaiting your acceptance");
    await recordEmployeeStat(employeeId, "totalAccepted", "busy");
    return populateJob(Booking.findById(job._id));
};

const rejectEmployeeJob = async (bookingId, employeeId, reason) => {
    const now = new Date();
    const job = await Booking.findOneAndUpdate(
        { _id: bookingId, assignedTo: employeeId, status: "assigned", assignments: { $elemMatch: { employee: employeeId, response: "pending" } } },
        {
            $set: { status: "confirmed", assignedTo: null, "assignments.$[assignment].response": "rejected", "assignments.$[assignment].responseReason": reason, "assignments.$[assignment].respondedAt": now },
            $push: { statusHistory: { status: "confirmed", message: `Assignment rejected: ${reason}`.slice(0, 500), changedBy: employeeId, changedAt: now } },
        },
        { new: true, runValidators: true, arrayFilters: [{ "assignment.employee": employeeId, "assignment.response": "pending" }] },
    );
    if (!job) throw new ApiError(409, "This booking is not awaiting your response");
    await recordEmployeeStat(employeeId, "totalRejected", "available");
    return populateJob(Booking.findById(job._id));
};

const updateEmployeeJobStatus = async (bookingId, employeeId, status, completionNotes) => {
    const current = await Booking.findOne({ _id: bookingId, assignedTo: employeeId }).select("status service priceFinalized workPhotos");
    if (!current) throw new ApiError(404, "Assigned booking not found");
    const next = { accepted: "on_the_way", on_the_way: "inprogress", inprogress: "completed" };
    if (next[current.status] !== status) throw new ApiError(409, `Cannot change booking from ${current.status} to ${status}`, ["Follow accepted → on_the_way → inprogress → completed"]);
    if (status === "completed" && !current.priceFinalized) throw new ApiError(409, "Finalize the customer-approved booking price before completing the job");
    if (status === "completed" && !["before", "after"].every((kind) => (current.workPhotos ?? []).some((photo) => photo.kind === kind))) throw new ApiError(409, "Add both before and after work photos before completing the booking");

    const updates = { status };
    if (status === "completed") {
        const completedAt = new Date();
        updates.completedAt = completedAt;
        updates.completionNotes = completionNotes;
        const service = await Service.findById(current.service).select("warrantyDays");
        if (service?.warrantyDays > 0) updates.warrantyUntil = new Date(completedAt.getTime() + service.warrantyDays * 86400000);
    }
    const updated = await Booking.findOneAndUpdate(
        { _id: current._id, assignedTo: employeeId, status: current.status },
        {
            $set: updates,
            $push: { statusHistory: { status, message: (status === "completed" ? completionNotes : `Employee updated booking to ${status}`).slice(0, 500), changedBy: employeeId } },
        }, { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Booking status changed while your update was being saved. Reload and try again.");
    if (status === "completed") await recordEmployeeStat(employeeId, "totalCompleted", "available");
    return populateJob(Booking.findById(updated._id));
};

const addEmployeeFeedback = async (bookingId, employeeId, rating, message) => {
    let bookingIdForRollback;
    let customerIdForRollback;
    let needsRollback = false;
    try {
        const booking = await Booking.findOne({ _id: bookingId, assignedTo: employeeId, status: "completed" }).select("customer customerFeedback");
        if (!booking) throw new ApiError(404, "Completed booking assigned to you was not found");
        if (booking.customerFeedback) throw new ApiError(409, "Feedback has already been submitted for this booking");
        bookingIdForRollback = booking._id;
        customerIdForRollback = booking.customer;
        const submittedAt = new Date();
        const customer = await Customer.findOneAndUpdate(
            { _id: booking.customer, "employeeFeedback.booking": { $ne: booking._id } },
            { $push: { employeeFeedback: { booking: booking._id, employee: employeeId, rating, message, submittedAt } } },
            { new: true },
        );
        if (!customer) throw new ApiError(409, "Customer feedback already exists or the customer record is missing");
        needsRollback = true;
        const updated = await Booking.findOneAndUpdate(
            { _id: booking._id, assignedTo: employeeId, status: "completed", customerFeedback: null },
            { $set: { customerFeedback: { rating, message, submittedBy: employeeId, submittedAt } } },
            { new: true, runValidators: true },
        );
        if (!updated) throw new ApiError(409, "Feedback was submitted concurrently. Reload the booking.");
        needsRollback = false;
        return populateJob(Booking.findById(updated._id));
    } catch (error) {
        if (needsRollback) await Customer.updateOne(
            { _id: customerIdForRollback },
            { $pull: { employeeFeedback: { booking: bookingIdForRollback, employee: employeeId } } },
        ).catch(() => {});
        throw error;
    }
};

const addWorkPhoto = async (bookingId, employeeId, { kind, url, caption }) => {
    const allowedStatuses = kind === "before" ? ["accepted", "on_the_way", "inprogress"] : ["inprogress", "completed"];
    const booking = await Booking.findOneAndUpdate(
        { _id: bookingId, assignedTo: employeeId, status: { $in: allowedStatuses } },
        { $push: { workPhotos: { kind, url, caption, addedBy: employeeId } } },
        { new: true, runValidators: true },
    );
    if (!booking) throw new ApiError(409, "Photos can only be added to your active assigned booking (before during work, after during or after work)");
    return populateJob(Booking.findById(booking._id));
};

const collectPayment = async (bookingId, employeeId, { amount, method, reference, note }) => {
    const current = await Booking.findOne({ _id: bookingId, assignedTo: employeeId, status: { $in: ["completed", "closed"] }, priceFinalized: true }).select("amount paidamount");
    if (!current) throw new ApiError(409, "Payment can only be collected for a completed, price-finalized booking assigned to you");
    if (amount > current.amount - current.paidamount) throw new ApiError(409, "Payment exceeds the remaining booking balance");
    const payment = await Payment.create({ booking: current._id, amount, method, reference, note, collectedBy: employeeId });
    try {
        const updated = await Booking.findOneAndUpdate(
            { _id: current._id, assignedTo: employeeId, status: { $in: ["completed", "closed"] }, $expr: { $lte: [{ $add: [{ $ifNull: ["$paidamount", 0] }, amount] }, "$amount"] } },
            [{
                $set: {
                    paidamount: { $add: [{ $ifNull: ["$paidamount", 0] }, amount] },
                    paymentStatus: {
                        $cond: [
                            { $gte: [{ $add: [{ $ifNull: ["$paidamount", 0] }, amount] }, "$amount"] },
                            "paid",
                            "partial",
                        ],
                    },
                },
            }],
            { new: true },
        );
        if (!updated) throw new ApiError(409, "Booking balance changed while collecting payment; reload and retry");
        return { booking: await populateJob(Booking.findById(updated._id)), payment };
    } catch (error) {
        await Payment.findByIdAndDelete(payment._id).catch(() => {});
        throw error;
    }
};

module.exports = { populateJob, getEmployeeJobs, getEmployeeHome, getEmployeeJob, acceptEmployeeJob, rejectEmployeeJob, updateEmployeeJobStatus, addEmployeeFeedback, addWorkPhoto, collectPayment };
