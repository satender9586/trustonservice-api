const mongoose = require("mongoose");
const Lead = require("../models/lead.model");
const Category = require("../models/category.model");
const Service = require("../models/service.model");
const ApiError = require("../utils/ApiError");
const { handleApiError: sendLeadError, sendApiResponse } = require("../utils/responseHandler");

const editableFields = ["firstname", "lastname", "email", "phone", "category", "services", "description"];
const validStatuses = new Set(["new", "contacted", "qualified", "confirmed", "lost"]);

const hasValue = (value) => typeof value === "string" && value.trim().length > 0;

// Create a lead. This endpoint can be used by a public enquiry form.
const createLead = async (req, res) => {
    const { firstname, lastname, email, phone, category, services, description } = req.body ?? {};
    const requiredFields = [firstname, email, phone, category, services];

    if (!requiredFields.every(hasValue)) {
        return res.status(400).json(new ApiError(400, "First name, email, phone, category, and service are required", []));
    }

    try {
        if (!mongoose.isObjectIdOrHexString(category) || !mongoose.isObjectIdOrHexString(services)) {
            return res.status(400).json(new ApiError(400, "Valid category and service IDs are required", []));
        }
        const [activeCategory, activeService] = await Promise.all([
            Category.findOne({ _id: category, isActive: true, isDeleted: false }),
            Service.findOne({ _id: services, isActive: true }),
        ]);
        if (!activeCategory) return res.status(400).json(new ApiError(400, "Selected category is unavailable", []));
        if (!activeService || String(activeService.category) !== String(activeCategory._id)) {
            return res.status(400).json(new ApiError(400, "Selected service is unavailable for this category", []));
        }
        const lead = await Lead.create({
            firstname: firstname.trim(),
            lastname: typeof lastname === "string" ? lastname.trim() : undefined,
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            category: activeCategory._id,
            services: activeService._id,
            description: typeof description === "string" ? description.trim() : undefined,
            statushistory: [{ status: "new", message: "Lead created from website enquiry" }],
        });
        return sendApiResponse(res, 201, "Lead created successfully", lead);
    } catch (error) {
        return sendLeadError(res, error, "Failed to create lead");
    }
};

// Return a filterable, paginated lead queue.
const getAllLeads = async (req, res) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) return res.status(400).json(new ApiError(400, "page must be positive and limit must be 1–100", []));
    const filter = {};
    if (req.query.status) {
        if (!validStatuses.has(req.query.status)) return res.status(400).json(new ApiError(400, "Invalid lead status", [...validStatuses]));
        filter.status = req.query.status;
    }
    if (req.query.category) {
        if (!mongoose.isObjectIdOrHexString(req.query.category)) return res.status(400).json(new ApiError(400, "Invalid category id", []));
        filter.category = req.query.category;
    }
    if (req.query.service) {
        if (!mongoose.isObjectIdOrHexString(req.query.service)) return res.status(400).json(new ApiError(400, "Invalid service id", []));
        filter.services = req.query.service;
    }
    if (req.query.from || req.query.to) {
        filter.createdAt = {};
        if (req.query.from) { const date = new Date(req.query.from); if (Number.isNaN(date.getTime())) return res.status(400).json(new ApiError(400, "Invalid from date", [])); filter.createdAt.$gte = date; }
        if (req.query.to) { const date = new Date(req.query.to); if (Number.isNaN(date.getTime())) return res.status(400).json(new ApiError(400, "Invalid to date", [])); date.setUTCHours(23,59,59,999); filter.createdAt.$lte = date; }
        if (filter.createdAt.$gte && filter.createdAt.$lte && filter.createdAt.$gte > filter.createdAt.$lte) return res.status(400).json(new ApiError(400, "from must be before to", []));
    }
    if (req.query.search !== undefined) {
        const search = String(req.query.search).trim().slice(0, 100);
        if (!search) return res.status(400).json(new ApiError(400, "search must not be empty", []));
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.$or = ["firstname", "lastname", "email", "phone"].map((field) => ({ [field]: new RegExp(escaped, "i") }));
    }
    try {
        const [items, total] = await Promise.all([
            Lead.find(filter).populate("category", "categoryname").populate("services", "servicename").populate("booking", "booking status scheduleAt assignedTo").populate("statushistory.changedby", "firstname lastname role").populate("followUps.createdBy", "firstname lastname").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
            Lead.countDocuments(filter),
        ]);
        return sendApiResponse(res, 200, "Leads retrieved successfully", { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    } catch (error) { return sendLeadError(res, error, "Failed to retrieve leads"); }
};

// Partially update a lead. Only explicitly supported fields can be changed.
const updateLead = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    }

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return res.status(400).json(new ApiError(400, "A JSON object is required", []));
    }

    const allowedFields = new Set(editableFields);
    const unknownFields = Object.keys(body).filter((field) => !allowedFields.has(field));
    if (unknownFields.length) {
        return res.status(400).json(new ApiError(400, "Unsupported lead fields", unknownFields));
    }

    const updates = {};
    for (const field of editableFields) {
        if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
        const value = body[field];
        updates[field] = typeof value === "string" ? value.trim() : value;
    }

    if (!Object.keys(updates).length) {
        return res.status(400).json(new ApiError(400, "No editable lead fields were provided", []));
    }

    if (typeof updates.email === "string") updates.email = updates.email.toLowerCase();
    try {
        const currentLead = await Lead.findOne({ _id: id, booking: null }).select("category services");
        if (!currentLead) {
            const existingLead = await Lead.findById(id).select("booking");
            if (!existingLead) return res.status(404).json(new ApiError(404, "Lead not found", []));
            return res.status(409).json(new ApiError(409, "A converted lead is locked to preserve booking and customer history", []));
        }
        const categoryId = updates.category ?? currentLead.category;
        const serviceId = updates.services ?? currentLead.services;
        if (!mongoose.isObjectIdOrHexString(String(categoryId)) || !mongoose.isObjectIdOrHexString(String(serviceId))) {
            return res.status(400).json(new ApiError(400, "Valid category and service IDs are required", []));
        }
        const [category, service] = await Promise.all([
            Category.findOne({ _id: categoryId, isActive: true, isDeleted: false }),
            Service.findOne({ _id: serviceId, isActive: true }),
        ]);
        if (!category || !service || String(service.category) !== String(category._id)) {
            return res.status(400).json(new ApiError(400, "Selected service is unavailable for this category", []));
        }
        const updatedLead = await Lead.findOneAndUpdate({ _id: id, booking: null }, { $set: updates }, {
            new: true,
            runValidators: true,
        });

        if (!updatedLead) {
            const existingLead = await Lead.findById(id).select("booking");
            if (!existingLead) return res.status(404).json(new ApiError(404, "Lead not found", []));
            if (existingLead.booking) return res.status(409).json(new ApiError(409, "A converted lead is locked to preserve booking and customer history", []));
            return res.status(409).json(new ApiError(409, "Lead changed while this update was being saved. Reload and try again.", []));
        }

        return sendApiResponse(res, 200, "Lead updated successfully", updatedLead);
    } catch (error) {
        return sendLeadError(res, error, "Failed to update lead");
    }
};

// Update a lead's status and require a note for the status history.
const updateLeadStatus = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    }

    const status = typeof req.body?.status === "string" ? req.body.status.trim().toLowerCase() : "";
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    const unknownFields = Object.keys(req.body ?? {}).filter((field) => !["status", "note", "lostReason"].includes(field));

    if (unknownFields.length) {
        return res.status(400).json(new ApiError(400, "Unsupported status update fields", unknownFields));
    }
    if (!validStatuses.has(status)) {
        return res.status(400).json(new ApiError(400, "Invalid lead status", [...validStatuses]));
    }
    if (!note || note.length > 500) return res.status(400).json(new ApiError(400, "A note between 1 and 500 characters is required", []));
    const lostReason = typeof req.body?.lostReason === "string" ? req.body.lostReason.trim() : "";
    if (status === "lost" && (lostReason.length < 3 || lostReason.length > 1000)) return res.status(400).json(new ApiError(400, "lostReason must contain 3–1000 characters when status is lost", []));
    if (status !== "lost" && req.body?.lostReason !== undefined) return res.status(400).json(new ApiError(400, "lostReason is only accepted when status is lost", []));

    try {
        const currentLead = await Lead.findById(id).select("status booking category services");
        if (!currentLead) {
            return res.status(404).json(new ApiError(404, "Lead not found", []));
        }
        if (currentLead.booking) return res.status(409).json(new ApiError(409, "A converted lead's status is retained as confirmed; manage the linked booking instead", []));
        if (status === "confirmed") {
            const [category, service] = await Promise.all([
                Category.findOne({ _id: currentLead.category, isActive: true, isDeleted: false }),
                Service.findOne({ _id: currentLead.services, isActive: true }),
            ]);
            if (!category || !service || String(service.category) !== String(category._id)) {
                return res.status(409).json(new ApiError(409, "Activate a valid category and matching service before confirming this lead", []));
            }
        }

        const updatedLead = await Lead.findOneAndUpdate(
            { _id: id, status: currentLead.status, booking: null },
            {
                $set: { status, ...(status === "lost" ? { lostReason } : {}) },
                $push: {
                    statushistory: {
                        status,
                        message: note,
                        changedby: req.user?.id,
                    },
                },
            },
            { new: true, runValidators: true },
        );

        if (!updatedLead) {
            return res.status(409).json(new ApiError(409, "Lead status changed while this update was being saved. Reload and try again.", []));
        }
        return sendApiResponse(res, 200, "Lead status and note updated successfully", updatedLead);
    } catch (error) {
        return sendLeadError(res, error, "Failed to update lead status");
    }
};


const addLeadFollowUp = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    const body = req.body ?? {};
    const unknown = Object.keys(body).filter((field) => !["note", "nextFollowUpAt"].includes(field));
    if (unknown.length) return res.status(400).json(new ApiError(400, "Unsupported follow-up fields", unknown));
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length < 2 || note.length > 1000) return res.status(400).json(new ApiError(400, "Follow-up note must contain 2–1000 characters", []));
    let nextFollowUpAt = null;
    if (body.nextFollowUpAt !== undefined && body.nextFollowUpAt !== null && body.nextFollowUpAt !== "") {
        nextFollowUpAt = new Date(body.nextFollowUpAt);
        if (Number.isNaN(nextFollowUpAt.getTime())) return res.status(400).json(new ApiError(400, "nextFollowUpAt must be a valid date", []));
    }
    try {
        const lead = await Lead.findOneAndUpdate({ _id: id, booking: null }, { $push: { followUps: { note, nextFollowUpAt, createdBy: req.user.id } } }, { new: true, runValidators: true }).populate("followUps.createdBy", "firstname lastname");
        if (!lead) {
            const existing = await Lead.findById(id).select("booking");
            if (!existing) return res.status(404).json(new ApiError(404, "Lead not found", []));
            return res.status(409).json(new ApiError(409, "Converted leads are locked; add follow-up notes to the linked booking", []));
        }
        return sendApiResponse(res, 201, "Lead follow-up added", lead);
    } catch (error) { return sendLeadError(res, error, "Failed to add lead follow-up"); }
};

const deleteLead = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    }

    try {
        const existingLead = await Lead.findById(id).select("booking");
        if (!existingLead) return res.status(404).json(new ApiError(404, "Lead not found", []));
        if (existingLead.booking) return res.status(409).json(new ApiError(409, "A lead linked to a booking cannot be deleted", []));
        const deletedLead = await Lead.findOneAndUpdate({ _id: id, booking: null }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: req.user.id } }, { new: true, runValidators: true });
        if (!deletedLead) {
            return res.status(409).json(new ApiError(409, "Lead changed while being deleted. Reload and retry.", []));
        }
        return sendApiResponse(res, 200, "Lead archived successfully", { id: deletedLead._id, isDeleted: true, deletedAt: deletedLead.deletedAt });
    } catch (error) {
        return sendLeadError(res, error, "Failed to delete lead");
    }
};


const restoreLead = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    try {
        const lead = await Lead.findOneAndUpdate({ _id: id, isDeleted: true, booking: null }, { $set: { isDeleted: false, deletedAt: null, deletedBy: null } }, { new: true, runValidators: true });
        if (!lead) return res.status(404).json(new ApiError(404, "Archived lead not found or linked booking prevents restore", []));
        return sendApiResponse(res, 200, "Lead restored", lead);
    } catch (error) { return sendLeadError(res, error, "Failed to restore lead"); }
};

module.exports = { createLead, getAllLeads, updateLead, updateLeadStatus, addLeadFollowUp, deleteLead, restoreLead };
