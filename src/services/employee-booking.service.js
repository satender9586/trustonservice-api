const Booking = require("../models/booking.model");
const Customer = require("../models/customer.model");
const Service = require("../models/service.model");
const ApiError = require("../utils/ApiError");

const populateJob = (query) => query
    .populate({ path: "customer", select: "firstName lastname phone email employeeFeedback", populate: { path: "employeeFeedback.employee", select: "firstname lastname" } })
    .populate("category", "categoryname")
    .populate("service", "servicename warrantyDays")
    .populate("assignedTo", "firstname lastname phone")
    .populate("assignments.employee", "firstname lastname phone")
    .populate("assignments.assignedBy", "firstname lastname")
    .populate("statusHistory.changedBy", "firstname lastname role")
    .populate("additionalItems.addedBy", "firstname lastname role")
    .populate("priceFinalizedBy", "firstname lastname")
    .populate("lead", "firstname lastname email phone status")
    .populate("complaints", "complaintNumber subject status priority createdAt assignedTo");

const getEmployeeJobs = async (employeeId, status) => {
    const filter = { assignedTo: employeeId };
    if (status) filter.status = status;
    return populateJob(Booking.find(filter).sort({ scheduleAt: 1 }));
};

const getEmployeeJob = async (bookingId, employeeId) => {
    const booking = await populateJob(Booking.findOne({ _id: bookingId, assignedTo: employeeId }));
    if (!booking) throw new ApiError(404, "Assigned booking not found");
    return booking;
};

const acceptEmployeeJob = async (bookingId, employeeId) => {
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
    return populateJob(Booking.findById(job._id));
};

const updateEmployeeJobStatus = async (bookingId, employeeId, status, completionNotes) => {
    const current = await Booking.findOne({ _id: bookingId, assignedTo: employeeId }).select("status service priceFinalized");
    if (!current) throw new ApiError(404, "Assigned booking not found");
    const next = { accepted: "on_the_way", on_the_way: "inprogress", inprogress: "completed" };
    if (next[current.status] !== status) throw new ApiError(409, `Cannot change booking from ${current.status} to ${status}`, ["Follow accepted → on_the_way → inprogress → completed"]);
    if (status === "completed" && !current.priceFinalized) throw new ApiError(409, "Finalize the customer-approved booking price before completing the job");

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

module.exports = { populateJob, getEmployeeJobs, getEmployeeJob, acceptEmployeeJob, rejectEmployeeJob, updateEmployeeJobStatus, addEmployeeFeedback };
