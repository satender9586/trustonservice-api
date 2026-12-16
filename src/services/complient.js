const mongoose = require("mongoose");
const Complaint = require("../models/complient.models");
const Booking = require("../models/booking.model");
const Customer = require("../models/customer.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");

const populateComplaint = (query) => query
    .populate("booking", "booking status completedAt scheduleAt address amount warrantyUntil")
    .populate("customer", "firstName lastname phone email")
    .populate("service", "servicename warrantyDays")
    .populate("category", "categoryname")
    .populate("assignedTo", "firstname lastname phone email")
    .populate("assignments.employee", "firstname lastname phone")
    .populate("assignments.assignedBy", "firstname lastname")
    .populate("history.changedBy", "firstname lastname role");

const normalizePhone = (phone) => String(phone ?? "").replace(/\D/g, "");

const getCompletedBooking = async ({ bookingId, bookingNumber, phone }) => {
    let booking;
    if (bookingId) {
        if (!mongoose.isObjectIdOrHexString(bookingId)) throw new ApiError(400, "A valid bookingId is required");
        booking = await Booking.findById(bookingId);
    } else {
        const normalizedPhone = normalizePhone(phone);
        if (!bookingNumber || normalizedPhone.length < 7) throw new ApiError(400, "Booking number and registered contact phone are required");
        booking = await Booking.findOne({ booking: String(bookingNumber).trim() }).populate("customer", "phone");
        if (!booking || normalizePhone(booking.customer?.phone) !== normalizedPhone) {
            throw new ApiError(404, "No completed booking matched those details");
        }
    }
    if (!booking) throw new ApiError(404, "Booking not found");
    if (!booking.completedAt || !["completed", "closed"].includes(booking.status)) {
        throw new ApiError(409, "A complaint can only be raised for a completed service booking");
    }
    if (!booking.customer) throw new ApiError(409, "The booking has no linked customer record");
    return booking;
};

const createComplaint = async ({ booking, input, source, actorId }) => {
    const complaint = await Complaint.create({
        booking: booking._id,
        customer: booking.customer._id ?? booking.customer,
        service: booking.service,
        category: booking.category,
        subject: input.subject.trim(),
        description: input.description.trim(),
        type: input.type ?? "service_quality",
        priority: input.priority ?? "normal",
        source,
        history: [{ status: "open", message: "Complaint received", changedBy: actorId }],
    });
    try {
        const [bookingLink, customerLink] = await Promise.all([
            Booking.updateOne({ _id: booking._id, status: { $in: ["completed", "closed"] }, completedAt: { $ne: null } }, { $addToSet: { complaints: complaint._id } }),
            Customer.updateOne({ _id: booking.customer._id ?? booking.customer }, { $addToSet: { complaints: complaint._id } }),
        ]);
        if ((bookingLink.matchedCount ?? bookingLink.n) !== 1 || (customerLink.matchedCount ?? customerLink.n) !== 1) {
            throw new ApiError(409, "The booking or customer changed while the complaint was being created. Retry the request.");
        }
        return populateComplaint(Complaint.findById(complaint._id));
    } catch (error) {
        await Promise.all([
            Booking.updateOne({ _id: booking._id }, { $pull: { complaints: complaint._id } }).catch(() => {}),
            Customer.updateOne({ _id: booking.customer._id ?? booking.customer }, { $pull: { complaints: complaint._id } }).catch(() => {}),
            Complaint.findByIdAndDelete(complaint._id).catch(() => {}),
        ]);
        throw error;
    }
};

const createPublicComplaint = async (input) => {
    const booking = await getCompletedBooking({ bookingNumber: input.bookingNumber, phone: input.phone });
    return createComplaint({ booking, input, source: "customer_portal" });
};

const createAdminComplaint = async (input, actorId) => {
    const booking = await getCompletedBooking({ bookingId: input.bookingId });
    return createComplaint({ booking, input, source: input.source ?? "admin", actorId });
};

const listComplaints = async ({ status, priority, customerId, bookingId } = {}) => {
    const filter = {};
    if (status) filter.status = status;
    if (priority) filter.priority = priority;
    if (customerId) filter.customer = customerId;
    if (bookingId) filter.booking = bookingId;
    return populateComplaint(Complaint.find(filter).sort({ updatedAt: -1 }));
};

const getComplaint = async (complaintId) => {
    const complaint = await populateComplaint(Complaint.findById(complaintId));
    if (!complaint) throw new ApiError(404, "Complaint not found");
    return complaint;
};

const assignComplaint = async (complaintId, employeeId, actorId, note) => {
    const employee = await User.findOne({ _id: employeeId, role: "employee" }).select("_id");
    if (!employee) throw new ApiError(404, "Employee not found");
    const complaint = await Complaint.findById(complaintId);
    if (!complaint) throw new ApiError(404, "Complaint not found");
    if (["resolved", "closed"].includes(complaint.status)) throw new ApiError(409, "Resolved or closed complaints cannot be assigned");
    if (String(complaint.assignedTo) === String(employeeId)) throw new ApiError(409, "This employee is already assigned to the complaint");

    const previousEmployee = complaint.assignedTo;
    const updated = await Complaint.findOneAndUpdate(
        { _id: complaintId, status: complaint.status, assignedTo: previousEmployee ?? null },
        {
            $set: { assignedTo: employeeId },
            $push: {
                assignments: { employee: employeeId, assignedBy: actorId, note },
                history: { status: complaint.status, message: previousEmployee ? "Complaint reassigned" : "Complaint assigned", changedBy: actorId },
            },
        },
        { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Complaint changed while assignment was being saved. Reload and retry.");
    return populateComplaint(Complaint.findById(updated._id));
};

const updateComplaintStatus = async ({ complaintId, status, message, actorId, employeeId }) => {
    const complaint = await Complaint.findOne({ _id: complaintId, ...(employeeId ? { assignedTo: employeeId } : {}) });
    if (!complaint) throw new ApiError(404, "Complaint not found or not assigned to you");
    const allowed = {
        in_progress: ["open", "reopened", "escalated"],
        resolved: ["in_progress"],
        escalated: ["open", "in_progress", "reopened"],
    };
    if (!allowed[status]?.includes(complaint.status)) throw new ApiError(409, `Cannot change complaint from ${complaint.status} to ${status}`);
    const now = new Date();
    const updates = { status };
    if (status === "resolved") {
        updates.resolution = message;
        updates.resolvedAt = now;
    }
    const updated = await Complaint.findOneAndUpdate(
        { _id: complaint._id, status: complaint.status, assignedTo: employeeId ?? complaint.assignedTo },
        { $set: updates, $push: { history: { status, message, changedBy: actorId, changedAt: now } } },
        { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Complaint changed while the update was being saved. Reload and retry.");
    return populateComplaint(Complaint.findById(updated._id));
};

const addComplaintNote = async (complaintId, actorId, message, employeeId) => {
    const current = await Complaint.findOne({ _id: complaintId, ...(employeeId ? { assignedTo: employeeId } : {}) }).select("status");
    if (!current) throw new ApiError(404, "Complaint not found or not assigned to you");
    if (current.status === "closed") throw new ApiError(409, "Closed complaints cannot receive notes");
    const updated = await Complaint.findOneAndUpdate(
        { _id: complaintId, status: current.status, ...(employeeId ? { assignedTo: employeeId } : {}) },
        { $push: { history: { status: current.status, message, changedBy: actorId } } },
        { new: true },
    );
    if (!updated) throw new ApiError(409, "Complaint changed while the note was being saved. Reload and retry.");
    return populateComplaint(Complaint.findById(updated._id));
};

const closeComplaint = async (complaintId, actorId, message) => {
    const now = new Date();
    const updated = await Complaint.findOneAndUpdate(
        { _id: complaintId, status: "resolved" },
        { $set: { status: "closed", closedAt: now }, $push: { history: { status: "closed", message, changedBy: actorId, changedAt: now } } },
        { new: true, runValidators: true },
    );
    if (!updated) {
        const existing = await Complaint.findById(complaintId).select("status");
        if (!existing) throw new ApiError(404, "Complaint not found");
        throw new ApiError(409, "Only resolved complaints can be closed");
    }
    return populateComplaint(Complaint.findById(updated._id));
};

const reopenComplaint = async (complaintId, actorId, reason) => {
    const now = new Date();
    const updated = await Complaint.findOneAndUpdate(
        { _id: complaintId, status: { $in: ["resolved", "closed"] } },
        { $set: { status: "reopened", reopenedAt: now, resolvedAt: null, closedAt: null, resolution: null, assignedTo: null }, $push: { history: { status: "reopened", message: reason, changedBy: actorId, changedAt: now } } },
        { new: true, runValidators: true },
    );
    if (!updated) {
        const existing = await Complaint.findById(complaintId).select("status");
        if (!existing) throw new ApiError(404, "Complaint not found");
        throw new ApiError(409, "Only resolved or closed complaints can be reopened");
    }
    return populateComplaint(Complaint.findById(updated._id));
};

const listEmployeeComplaints = (employeeId, status) => {
    const filter = { assignedTo: employeeId };
    if (status) filter.status = status;
    return populateComplaint(Complaint.find(filter).sort({ updatedAt: -1 }));
};

const getEmployeeComplaint = async (complaintId, employeeId) => {
    const complaint = await populateComplaint(Complaint.findOne({ _id: complaintId, assignedTo: employeeId }));
    if (!complaint) throw new ApiError(404, "Complaint not found or not assigned to you");
    return complaint;
};

module.exports = {
    createPublicComplaint,
    createAdminComplaint,
    listComplaints,
    getComplaint,
    assignComplaint,
    updateComplaintStatus,
    addComplaintNote,
    closeComplaint,
    reopenComplaint,
    listEmployeeComplaints,
    getEmployeeComplaint,
};
