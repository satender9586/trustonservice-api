const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const complaintService = require("../services/complient");

const types = new Set(["service_quality", "damage", "technician_behavior", "billing", "warranty", "other"]);
const priorities = new Set(["low", "normal", "high", "urgent"]);
const statuses = new Set(["open", "in_progress", "escalated", "resolved", "closed", "reopened"]);
const validId = (id) => mongoose.isObjectIdOrHexString(id);
const run = (res, fallback, action) => action().catch((error) => handleApiError(res, error, fallback));

const validateIssue = (body) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "A JSON object is required";
    if (typeof body.subject !== "string" || body.subject.trim().length < 3 || body.subject.trim().length > 120) return "Subject must contain 3–120 characters";
    if (typeof body.description !== "string" || body.description.trim().length < 10 || body.description.trim().length > 3000) return "Description must contain 10–3000 characters";
    if (body.type !== undefined && !types.has(body.type)) return `Type must be one of: ${[...types].join(", ")}`;
    if (body.priority !== undefined && !priorities.has(body.priority)) return `Priority must be one of: ${[...priorities].join(", ")}`;
    return null;
};

const intakeComplaint = (req, res) => {
    const body = req.body ?? {};
    const error = validateIssue(body);
    if (error) return sendApiError(res, 400, error);
    const unknown = Object.keys(body).filter((key) => !["bookingNumber", "phone", "subject", "description", "type"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported customer complaint fields", unknown);
    return run(res, "Failed to submit complaint", async () => sendApiResponse(
        res, 201, "Complaint submitted successfully",
        await complaintService.createPublicComplaint(body),
    ));
};

const createComplaint = (req, res) => {
    const body = req.body ?? {};
    const error = validateIssue(body);
    if (error) return sendApiError(res, 400, error);
    if (!validId(body.bookingId)) return sendApiError(res, 400, "A valid bookingId is required");
    const unknown = Object.keys(body).filter((key) => !["bookingId", "subject", "description", "type", "priority", "source"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported complaint fields", unknown);
    if (body.source !== undefined && !["admin", "phone"].includes(body.source)) return sendApiError(res, 400, "Source must be admin or phone");
    return run(res, "Failed to create complaint", async () => sendApiResponse(
        res, 201, "Complaint created successfully",
        await complaintService.createAdminComplaint(body, req.user.id),
    ));
};

const listComplaints = (req, res) => {
    const { status, priority, customerId, bookingId } = req.query;
    if (status && !statuses.has(status)) return sendApiError(res, 400, "Invalid complaint status", [...statuses]);
    if (priority && !priorities.has(priority)) return sendApiError(res, 400, "Invalid complaint priority", [...priorities]);
    if (customerId && !validId(customerId)) return sendApiError(res, 400, "Invalid customerId");
    if (bookingId && !validId(bookingId)) return sendApiError(res, 400, "Invalid bookingId");
    return run(res, "Failed to retrieve complaints", async () => sendApiResponse(
        res, 200, "Complaints retrieved successfully",
        await complaintService.listComplaints({ status, priority, customerId, bookingId }),
    ));
};

const getComplaint = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    return run(res, "Failed to retrieve complaint", async () => sendApiResponse(
        res, 200, "Complaint retrieved successfully", await complaintService.getComplaint(req.params.id),
    ));
};

const assignComplaint = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const body = req.body ?? {};
    if (!validId(body.employeeId)) return sendApiError(res, 400, "A valid employeeId is required");
    const unknown = Object.keys(body).filter((key) => !["employeeId", "note"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported assignment fields", unknown);
    if (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500)) return sendApiError(res, 400, "Assignment note must be 500 characters or fewer");
    return run(res, "Failed to assign complaint", async () => sendApiResponse(
        res, 200, "Complaint assigned successfully",
        await complaintService.assignComplaint(req.params.id, body.employeeId, req.user.id, body.note?.trim()),
    ));
};

const updateAdminStatus = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const body = req.body ?? {};
    if (!body || !["in_progress", "resolved", "escalated"].includes(body.status)) return sendApiError(res, 400, "Status must be in_progress, resolved, or escalated");
    if (Object.keys(body).some((key) => !["status", "message"].includes(key))) return sendApiError(res, 400, "Only status and message are supported");
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const minimum = body.status === "resolved" ? 10 : 2;
    if (message.length < minimum || message.length > 1000) return sendApiError(res, 400, `A message between ${minimum} and 1000 characters is required`);
    return run(res, "Failed to update complaint status", async () => sendApiResponse(
        res, 200, "Complaint status updated successfully",
        await complaintService.updateComplaintStatus({ complaintId: req.params.id, status: body.status, message, actorId: req.user.id }),
    ));
};

const addNote = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 2 || message.length > 1000) return sendApiError(res, 400, "A note between 2 and 1000 characters is required");
    if (Object.keys(req.body ?? {}).some((key) => key !== "message")) return sendApiError(res, 400, "Only message is supported");
    return run(res, "Failed to add complaint note", async () => sendApiResponse(
        res, 201, "Complaint note added successfully",
        await complaintService.addComplaintNote(req.params.id, req.user.id, message),
    ));
};

const closeComplaint = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const body = req.body ?? {};
    const message = typeof body.message === "string" ? body.message.trim() : "Complaint closed by admin";
    if (message.length < 2 || message.length > 1000) return sendApiError(res, 400, "Close note must contain 2–1000 characters");
    if (Object.keys(body).some((key) => key !== "message")) return sendApiError(res, 400, "Only message is supported");
    return run(res, "Failed to close complaint", async () => sendApiResponse(
        res, 200, "Complaint closed successfully",
        await complaintService.closeComplaint(req.params.id, req.user.id, message),
    ));
};

const reopenComplaint = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const body = req.body ?? {};
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason.length < 5 || reason.length > 1000) return sendApiError(res, 400, "A reopen reason between 5 and 1000 characters is required");
    if (Object.keys(body).some((key) => key !== "reason")) return sendApiError(res, 400, "Only reason is supported");
    return run(res, "Failed to reopen complaint", async () => sendApiResponse(
        res, 200, "Complaint reopened successfully",
        await complaintService.reopenComplaint(req.params.id, req.user.id, reason),
    ));
};

const listMyComplaints = (req, res) => {
    if (req.query.status && !statuses.has(req.query.status)) return sendApiError(res, 400, "Invalid complaint status", [...statuses]);
    return run(res, "Failed to retrieve assigned complaints", async () => sendApiResponse(
        res, 200, "Assigned complaints retrieved successfully",
        await complaintService.listEmployeeComplaints(req.user.id, req.query.status),
    ));
};

const getMyComplaint = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    return run(res, "Failed to retrieve assigned complaint", async () => sendApiResponse(
        res, 200, "Assigned complaint retrieved successfully",
        await complaintService.getEmployeeComplaint(req.params.id, req.user.id),
    ));
};

const updateMyComplaintStatus = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const { status, message } = req.body ?? {};
    if (!["in_progress", "resolved"].includes(status)) return sendApiError(res, 400, "Status must be in_progress or resolved");
    if (Object.keys(req.body ?? {}).some((key) => !["status", "message"].includes(key))) return sendApiError(res, 400, "Only status and message are supported");
    const note = typeof message === "string" ? message.trim() : "";
    const minimum = status === "resolved" ? 10 : 2;
    if (note.length < minimum || note.length > 1000) return sendApiError(res, 400, `A message between ${minimum} and 1000 characters is required`);
    return run(res, "Failed to update assigned complaint", async () => sendApiResponse(
        res, 200, "Complaint status updated successfully",
        await complaintService.updateComplaintStatus({ complaintId: req.params.id, status, message: note, actorId: req.user.id, employeeId: req.user.id }),
    ));
};

const addMyComplaintNote = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid complaint id");
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length < 2 || message.length > 1000) return sendApiError(res, 400, "A note between 2 and 1000 characters is required");
    return run(res, "Failed to add complaint note", async () => sendApiResponse(
        res, 201, "Complaint note added successfully",
        await complaintService.addComplaintNote(req.params.id, req.user.id, message, req.user.id),
    ));
};

module.exports = {
    intakeComplaint,
    createComplaint,
    listComplaints,
    getComplaint,
    assignComplaint,
    updateAdminStatus,
    addNote,
    closeComplaint,
    reopenComplaint,
    listMyComplaints,
    getMyComplaint,
    updateMyComplaintStatus,
    addMyComplaintNote,
};
