const mongoose = require("mongoose");
const Lead = require("../models/lead.model");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");

const editableFields = ["firstname", "lastname", "email", "phone", "category", "services", "description"];
const validStatuses = new Set(["new", "contacted", "qualified", "confirmed", "lost"]);

const sendLeadError = (res, error, fallbackMessage) => {
    if (error?.code === 11000) {
        return res.status(409).json(new ApiError(409, "A lead with this email already exists", [error.keyValue?.email ?? "email"]));
    }

    if (error?.name === "ValidationError" || error?.name === "CastError") {
        return res.status(400).json(new ApiError(400, "Lead data is invalid", [error.message]));
    }

    return res.status(500).json(new ApiError(500, fallbackMessage, [error?.message ?? "Unknown server error"]));
};

const hasValue = (value) => typeof value === "string"
    ? value.trim().length > 0
    : value !== undefined && value !== null;

// Create a lead. This endpoint can be used by a public enquiry form.
const createLead = async (req, res) => {
    const { firstname, lastname, email, phone, category, services, description } = req.body ?? {};
    const requiredFields = [firstname, email, phone, category, services];

    if (!requiredFields.every(hasValue)) {
        return res.status(400).json(new ApiError(400, "First name, email, phone, category, and service are required", []));
    }

    try {
        const lead = await Lead.create({ firstname, lastname, email, phone, category, services, description });
        return res.status(201).json(new ApiResponse(201, "Lead created successfully", lead));
    } catch (error) {
        return sendLeadError(res, error, "Failed to create lead");
    }
};

// Return leads newest first. An empty collection is a valid empty result.
const getAllLeads = async (_req, res) => {
    try {
        const leads = await Lead.find().sort({ createdAt: -1 });
        return res.status(200).json(new ApiResponse(200, "Leads retrieved successfully", leads));
    } catch (error) {
        return sendLeadError(res, error, "Failed to retrieve leads");
    }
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
        const updatedLead = await Lead.findByIdAndUpdate(id, { $set: updates }, {
            new: true,
            runValidators: true,
        });

        if (!updatedLead) {
            return res.status(409).json(new ApiError(409, "Lead changed while this update was being saved. Reload and try again.", []));
        }

        return res.status(200).json(new ApiResponse(200, "Lead updated successfully", updatedLead));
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
    const unknownFields = Object.keys(req.body ?? {}).filter((field) => !["status", "note"].includes(field));

    if (unknownFields.length) {
        return res.status(400).json(new ApiError(400, "Unsupported status update fields", unknownFields));
    }
    if (!validStatuses.has(status)) {
        return res.status(400).json(new ApiError(400, "Invalid lead status", [...validStatuses]));
    }
    if (!note || note.length > 500) {
        return res.status(400).json(new ApiError(400, "A note between 1 and 500 characters is required", []));
    }

    try {
        const currentLead = await Lead.findById(id).select("status");
        if (!currentLead) {
            return res.status(404).json(new ApiError(404, "Lead not found", []));
        }

        const updatedLead = await Lead.findOneAndUpdate(
            { _id: id, status: currentLead.status },
            {
                $set: { status },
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
        return res.status(200).json(new ApiResponse(200, "Lead status and note updated successfully", updatedLead));
    } catch (error) {
        return sendLeadError(res, error, "Failed to update lead status");
    }
};

const deleteLead = async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
        return res.status(400).json(new ApiError(400, "Invalid lead id", []));
    }

    try {
        const deletedLead = await Lead.findByIdAndDelete(id);
        if (!deletedLead) {
            return res.status(404).json(new ApiError(404, "Lead not found", []));
        }
        return res.status(200).json(new ApiResponse(200, "Lead deleted successfully", { id: deletedLead._id }));
    } catch (error) {
        return sendLeadError(res, error, "Failed to delete lead");
    }
};

module.exports = { createLead, getAllLeads, updateLead, updateLeadStatus, deleteLead };
