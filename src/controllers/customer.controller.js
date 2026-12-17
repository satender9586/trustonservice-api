const mongoose = require("mongoose");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const customerService = require("../services/customer.service");

const run = (res, fallback, action) => action().catch((error) => handleApiError(res, error, fallback));
const validId = (value) => mongoose.isObjectIdOrHexString(value);
const customerFields = ["firstName", "lastname", "phone", "email", "notes", "tags", "source"];
const addressFields = [...customerService.addressFields, "isDefault"];
const sources = new Set(["website", "phone", "walk_in", "lead", "admin", "other"]);
const addressLabels = new Set(["home", "office", "other"]);

const phoneValid = (phone) => typeof phone === "string" && phone.trim().length <= 40 && phone.replace(/\D/g, "").length >= 7 && phone.replace(/\D/g, "").length <= 15;
const emailValid = (email) => email === undefined || email === null || email === "" || (typeof email === "string" && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()));
const validateCustomer = (body, partial = false) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "A JSON object is required";
    const unknown = Object.keys(body).filter((key) => !customerFields.includes(key));
    if (unknown.length) return `Unsupported customer fields: ${unknown.join(", ")}`;
    if (!partial || body.firstName !== undefined) {
        if (typeof body.firstName !== "string" || body.firstName.trim().length < 2 || body.firstName.trim().length > 80) return "firstName must contain 2–80 characters";
    }
    if (!partial || body.phone !== undefined) {
        if (!phoneValid(body.phone)) return "A valid phone number with 7–15 digits is required";
    }
    if (body.lastname !== undefined && (typeof body.lastname !== "string" || body.lastname.trim().length > 80)) return "lastname must be text with at most 80 characters";
    if (!emailValid(body.email)) return "email must be a valid email address";
    if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 3000)) return "notes must be text with at most 3000 characters";
    if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.length > 30 || body.tags.some((tag) => typeof tag !== "string" || !tag.trim() || tag.trim().length > 40))) return "tags must be an array of at most 30 non-empty strings, each up to 40 characters";
    if (body.source !== undefined && !sources.has(body.source)) return `source must be one of: ${[...sources].join(", ")}`;
    return null;
};

const validateAddress = (body, partial = false) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "A JSON object is required";
    const unknown = Object.keys(body).filter((key) => !addressFields.includes(key));
    if (unknown.length) return `Unsupported address fields: ${unknown.join(", ")}`;
    for (const [field, min, max] of [["line", 3, 250], ["area", 2, 120]]) {
        if ((!partial || body[field] !== undefined) && (typeof body[field] !== "string" || body[field].trim().length < min || body[field].trim().length > max)) return `${field} must contain ${min}–${max} characters`;
    }
    for (const [field, max] of Object.entries({ name: 80, phone: 40, line2: 250, city: 100, state: 100, pincode: 20, country: 80, landmark: 150, instructions: 500, address: 1000 })) {
        if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].trim().length > max)) return `${field} must be text with at most ${max} characters`;
    }
    if (body.label !== undefined && !addressLabels.has(body.label)) return `label must be one of: ${[...addressLabels].join(", ")}`;
    if (body.phone !== undefined && body.phone && !phoneValid(body.phone)) return "Address phone must contain 7–15 digits";
    if (body.isDefault !== undefined && typeof body.isDefault !== "boolean") return "isDefault must be a boolean";
    if (body.location !== undefined) {
        if (!body.location || typeof body.location !== "object" || Array.isArray(body.location)) return "location must contain latitude and longitude";
        const { latitude, longitude } = body.location;
        if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) return "location.latitude must be between -90 and 90";
        if (typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return "location.longitude must be between -180 and 180";
    }
    return null;
};

const parsePage = (req, res, defaultLimit = 20) => {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const limit = req.query.limit === undefined ? defaultLimit : Number(req.query.limit);
    if (!Number.isInteger(page) || page < 1) { sendApiError(res, 400, "page must be a positive integer"); return null; }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) { sendApiError(res, 400, "limit must be an integer from 1 to 100"); return null; }
    return { page, limit };
};

const parseDateRange = (req, res) => {
    const { from, to } = req.query;
    const dateKey = (value) => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    };
    if ((from && !dateKey(from)) || (to && !dateKey(to))) { sendApiError(res, 400, "from and to must use YYYY-MM-DD format"); return null; }
    if (from && to && from > to) { sendApiError(res, 400, "from must be on or before to"); return null; }
    return { from: from ? new Date(`${from}T00:00:00.000Z`) : undefined, to: to ? new Date(`${to}T23:59:59.999Z`) : undefined };
};

const createCustomer = (req, res) => {
    const body = req.body ?? {};
    const error = validateCustomer(body);
    if (error) return sendApiError(res, 400, error);
    return run(res, "Failed to create customer", async () => sendApiResponse(res, 201, "Customer created successfully", await customerService.createCustomer({ ...body, email: body.email?.trim().toLowerCase() || undefined }, req.user.id)));
};

const listCustomers = (req, res) => {
    const page = parsePage(req, res);
    if (!page) return;
    const range = parseDateRange(req, res);
    if (!range) return;
    const isActive = req.query.isActive === undefined ? undefined : req.query.isActive === "true" ? true : req.query.isActive === "false" ? false : null;
    if (isActive === null) return sendApiError(res, 400, "isActive must be true or false");
    if (req.query.source && !sources.has(req.query.source)) return sendApiError(res, 400, "Invalid customer source", [...sources]);
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : undefined;
    if (req.query.search !== undefined && !search) return sendApiError(res, 400, "search must be a non-empty string");
    if (req.query.includeArchived !== undefined && !["true", "false"].includes(req.query.includeArchived)) return sendApiError(res, 400, "includeArchived must be true or false");
    return run(res, "Failed to retrieve customers", async () => sendApiResponse(res, 200, "Customers retrieved successfully", await customerService.listCustomers({ ...page, search, isActive, source: req.query.source, includeArchived: req.query.includeArchived === "true", ...range })));
};

const getCustomer = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    return run(res, "Failed to retrieve customer", async () => sendApiResponse(res, 200, "Customer retrieved successfully", await customerService.getCustomer(req.params.id)));
};

const updateCustomer = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    const body = req.body ?? {};
    const error = validateCustomer(body, true);
    if (error) return sendApiError(res, 400, error);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one customer field is required");
    const updates = { ...body };
    if (Object.hasOwn(body, "email")) updates.email = body.email?.trim().toLowerCase() || undefined;
    return run(res, "Failed to update customer", async () => sendApiResponse(res, 200, "Customer updated successfully", await customerService.updateCustomer(req.params.id, updates, req.user.id)));
};

const setCustomerActive = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    const body = req.body ?? {};
    if (Object.keys(body).length !== 1 || typeof body.isActive !== "boolean") return sendApiError(res, 400, "Payload must contain only boolean isActive");
    return run(res, "Failed to update customer status", async () => sendApiResponse(res, 200, "Customer status updated successfully", await customerService.setCustomerActive(req.params.id, body.isActive, req.user.id)));
};

const archiveCustomer = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Customer archive does not accept a payload");
    return run(res, "Failed to archive customer", async () => sendApiResponse(res, 200, "Customer archived successfully", await customerService.archiveCustomer(req.params.id, req.user.id)));
};

const restoreCustomer = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Customer restore does not accept a payload");
    return run(res, "Failed to restore customer", async () => sendApiResponse(res, 200, "Customer restored successfully", await customerService.restoreCustomer(req.params.id, req.user.id)));
};

const getCustomerHistory = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    const page = parsePage(req, res, 10);
    if (!page) return;
    const type = req.query.type ?? "all";
    if (!new Set(["all", "bookings", "leads", "complaints", "reviews", "payments", "employeeFeedback"]).has(type)) return sendApiError(res, 400, "Invalid history type", ["all", "bookings", "leads", "complaints", "reviews", "payments", "employeeFeedback"]);
    return run(res, "Failed to retrieve customer history", async () => sendApiResponse(res, 200, "Customer history retrieved successfully", await customerService.getCustomerHistory(req.params.id, { ...page, type })));
};

const createAddress = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid customer id");
    const body = req.body ?? {};
    const error = validateAddress(body);
    if (error) return sendApiError(res, 400, error);
    return run(res, "Failed to add customer address", async () => sendApiResponse(res, 201, "Customer address added successfully", await customerService.addCustomerAddress(req.params.id, body, req.user.id)));
};

const updateAddress = (req, res) => {
    if (!validId(req.params.id) || !validId(req.params.addressId)) return sendApiError(res, 400, "Invalid customer or address id");
    const body = req.body ?? {};
    const error = validateAddress(body, true);
    if (error) return sendApiError(res, 400, error);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one address field is required");
    return run(res, "Failed to update customer address", async () => sendApiResponse(res, 200, "Customer address updated successfully", await customerService.updateCustomerAddress(req.params.id, req.params.addressId, body, req.user.id)));
};

const setDefaultAddress = (req, res) => {
    if (!validId(req.params.id) || !validId(req.params.addressId)) return sendApiError(res, 400, "Invalid customer or address id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Set-default action does not accept a payload");
    return run(res, "Failed to set default address", async () => sendApiResponse(res, 200, "Default customer address updated", await customerService.setDefaultCustomerAddress(req.params.id, req.params.addressId, req.user.id)));
};

const deleteAddress = (req, res) => {
    if (!validId(req.params.id) || !validId(req.params.addressId)) return sendApiError(res, 400, "Invalid customer or address id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Address deletion does not accept a payload");
    return run(res, "Failed to delete customer address", async () => sendApiResponse(res, 200, "Customer address deleted successfully", await customerService.deleteCustomerAddress(req.params.id, req.params.addressId, req.user.id)));
};

module.exports = { createCustomer, listCustomers, getCustomer, updateCustomer, setCustomerActive, archiveCustomer, restoreCustomer, getCustomerHistory, createAddress, updateAddress, setDefaultAddress, deleteAddress };
