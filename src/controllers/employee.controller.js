const mongoose = require("mongoose");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const { addAdditionalItem, finalizeBookingPrice } = require("../services/booking-pricing.service");
const employeeBooking = require("../services/employee-booking.service");

const statuses = new Set(["assigned", "accepted", "on_the_way", "inprogress", "completed", "closed", "pending"]);
const validateEmployee = (req, res) => {
    if (req.user?.role === "employee" && mongoose.isObjectIdOrHexString(req.user.id)) return true;
    sendApiError(res, 403, "Employee access is required");
    return false;
};
const validateBookingId = (id, res) => {
    if (mongoose.isObjectIdOrHexString(id)) return true;
    sendApiError(res, 400, "Invalid booking id");
    return false;
};
const run = (res, fallback, callback) => callback().catch((error) => handleApiError(res, error, fallback));

const getMyJobs = (req, res) => {
    if (!validateEmployee(req, res)) return;
    if (req.query.status && !statuses.has(req.query.status)) return sendApiError(res, 400, "Invalid job status", [...statuses]);
    return run(res, "Failed to retrieve employee jobs", async () => sendApiResponse(res, 200, "Employee jobs retrieved successfully", await employeeBooking.getEmployeeJobs(req.user.id, req.query.status)));
};

const getMyHome = (req, res) => {
    if (!validateEmployee(req, res)) return;
    return run(res, "Failed to retrieve employee home", async () => sendApiResponse(res, 200, "Employee home retrieved successfully", await employeeBooking.getEmployeeHome(req.user.id)));
};

const getMyJobById = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    return run(res, "Failed to retrieve booking", async () => sendApiResponse(res, 200, "Assigned booking retrieved successfully", await employeeBooking.getEmployeeJob(req.params.id, req.user.id)));
};

const acceptJob = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Accept request does not accept a payload");
    return run(res, "Failed to accept booking", async () => sendApiResponse(res, 200, "Booking accepted", await employeeBooking.acceptEmployeeJob(req.params.id, req.user.id)));
};

const rejectJob = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    const body = req.body ?? {};
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const unknown = Object.keys(body).filter((field) => field !== "reason");
    if (unknown.length) return sendApiError(res, 400, "Unsupported rejection fields", unknown);
    if (reason.length < 5 || reason.length > 500) return sendApiError(res, 400, "A rejection reason between 5 and 500 characters is required");
    return run(res, "Failed to reject booking", async () => sendApiResponse(res, 200, "Booking rejected and returned to the admin queue", await employeeBooking.rejectEmployeeJob(req.params.id, req.user.id, reason)));
};

const addEmployeePriceItem = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    return run(res, "Failed to add additional price item", async () => {
        const booking = await addAdditionalItem({ bookingId: req.params.id, bookingFilter: { assignedTo: req.user.id }, body: req.body, actor: req.user });
        return sendApiResponse(res, 201, "Additional price item added", await employeeBooking.getEmployeeJob(booking._id, req.user.id));
    });
};

const finalizeEmployeePrice = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Price finalization does not accept a payload");
    return run(res, "Failed to finalize booking price", async () => {
        const booking = await finalizeBookingPrice({ bookingId: req.params.id, bookingFilter: { assignedTo: req.user.id }, actor: req.user });
        return sendApiResponse(res, 200, "Booking price finalized", await employeeBooking.getEmployeeJob(booking._id, req.user.id));
    });
};

const updateJobStatus = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    const body = req.body ?? {};
    const allowedFields = ["status", "completionNotes"];
    const unknown = Object.keys(body).filter((field) => !allowedFields.includes(field));
    if (unknown.length) return sendApiError(res, 400, "Unsupported status update fields", unknown);
    if (!["on_the_way", "inprogress", "completed"].includes(body.status)) return sendApiError(res, 400, "Status must be on_the_way, inprogress, or completed");
    const notes = typeof body.completionNotes === "string" ? body.completionNotes.trim() : "";
    if (body.status === "completed" && (notes.length < 5 || notes.length > 2000)) return sendApiError(res, 400, "Completion requires a note between 5 and 2000 characters");
    return run(res, "Failed to update booking status", async () => sendApiResponse(res, 200, "Booking status updated successfully", await employeeBooking.updateEmployeeJobStatus(req.params.id, req.user.id, body.status, notes)));
};

const addCustomerFeedback = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    const body = req.body ?? {};
    const unknown = Object.keys(body).filter((field) => !["rating", "message"].includes(field));
    if (unknown.length) return sendApiError(res, 400, "Unsupported feedback fields", unknown);
    const rating = Number(body.rating);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return sendApiError(res, 400, "Rating must be an integer from 1 to 5");
    if (message.length < 2 || message.length > 1000) return sendApiError(res, 400, "Feedback message must be between 2 and 1000 characters");
    return run(res, "Failed to save customer feedback", async () => sendApiResponse(res, 201, "Customer feedback saved", await employeeBooking.addEmployeeFeedback(req.params.id, req.user.id, rating, message)));
};

const addWorkPhoto = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => !["kind", "url", "caption"].includes(key))) return sendApiError(res, 400, "Only kind, url, and caption are supported");
    if (!["before", "after"].includes(body.kind) || typeof body.url !== "string" || !/^https:\/\//i.test(body.url.trim()) || body.url.trim().length > 2000) return sendApiError(res, 400, "kind must be before or after and url must be a valid HTTPS asset URL");
    if (body.caption !== undefined && (typeof body.caption !== "string" || body.caption.trim().length > 500)) return sendApiError(res, 400, "caption must be 500 characters or fewer");
    return run(res, "Failed to save work photo", async () => sendApiResponse(res, 201, "Work photo saved", await employeeBooking.addWorkPhoto(req.params.id, req.user.id, { kind: body.kind, url: body.url.trim(), caption: body.caption?.trim() })));
};

const collectPayment = (req, res) => {
    if (!validateEmployee(req, res) || !validateBookingId(req.params.id, res)) return;
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => !["amount", "method", "reference", "note"].includes(key))) return sendApiError(res, 400, "Unsupported payment fields");
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-8) return sendApiError(res, 400, "amount must be a positive value with at most two decimal places");
    if (!["cash", "upi"].includes(body.method)) return sendApiError(res, 400, "method must be cash or upi");
    if (body.method === "upi" && (typeof body.reference !== "string" || !body.reference.trim())) return sendApiError(res, 400, "UPI payments require a transaction reference");
    if (body.reference !== undefined && (typeof body.reference !== "string" || body.reference.trim().length > 120)) return sendApiError(res, 400, "reference must be 120 characters or fewer");
    if (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500)) return sendApiError(res, 400, "note must be 500 characters or fewer");
    return run(res, "Failed to collect payment", async () => sendApiResponse(res, 201, "Payment collected", await employeeBooking.collectPayment(req.params.id, req.user.id, { amount, method: body.method, reference: body.reference?.trim(), note: body.note?.trim() })));
};

module.exports = { getMyHome, getMyJobs, getMyJobById, acceptJob, rejectJob, addEmployeePriceItem, finalizeEmployeePrice, updateJobStatus, addCustomerFeedback, addWorkPhoto, collectPayment };
