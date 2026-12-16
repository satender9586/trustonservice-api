const mongoose = require("mongoose");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const catalogService = require("../services/catalog.service");

const run = (res, fallback, action) => action().catch((error) => handleApiError(res, error, fallback));
const validId = (value) => mongoose.isObjectIdOrHexString(value);
const categoryFields = ["categoryname", "slug", "description", "image", "sortorder"];
const serviceFields = ["servicename", "category", "slug", "description", "image", "sortorder", "startingPrice", "staringPrice", "durationMinutes", "warrantyDays"];

const parseListQuery = (req, res) => {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isInteger(page) || page < 1) return sendApiError(res, 400, "page must be a positive integer");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return sendApiError(res, 400, "limit must be an integer from 1 to 100");
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : undefined;
    if (req.query.search !== undefined && !search) return sendApiError(res, 400, "search must be a non-empty string");
    return { page, limit, search };
};

const validateBody = (body, allowed, required = []) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "A JSON object is required";
    const unknown = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unknown.length) return `Unsupported fields: ${unknown.join(", ")}`;
    for (const field of required) {
        if (typeof body[field] !== "string" || !body[field].trim()) return `${field} is required`;
    }
    return null;
};

const validateActiveBody = (body) => {
    if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.isActive !== "boolean") return "Payload must contain only boolean isActive";
    return null;
};

const validateNumericFields = (body, ranges) => {
    for (const [field, { min, max, integer = false }] of Object.entries(ranges)) {
        if (body[field] === undefined) continue;
        const value = body[field];
        if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            return `${field} must be a ${integer ? "whole number" : "number"} from ${min} to ${max}`;
        }
    }
    return null;
};

const validateOptionalText = (body, limits) => {
    for (const [field, max] of Object.entries(limits)) {
        if (body[field] !== undefined && (typeof body[field] !== "string" || body[field].trim().length > max)) {
            return `${field} must be text with at most ${max} characters`;
        }
    }
    return null;
};

const listCategories = (req, res) => {
    const query = parseListQuery(req, res);
    if (!query) return;
    return run(res, "Failed to retrieve categories", async () => sendApiResponse(res, 200, "Categories retrieved successfully", await catalogService.listCategories(query)));
};

const listAdminCategories = (req, res) => {
    const query = parseListQuery(req, res);
    if (!query) return;
    return run(res, "Failed to retrieve categories", async () => sendApiResponse(res, 200, "Categories retrieved successfully", await catalogService.listCategories({ ...query, includeInactive: true })));
};

const getCategory = (req, res, includeInactive = false) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid category id");
    return run(res, "Failed to retrieve category", async () => sendApiResponse(res, 200, "Category retrieved successfully", await catalogService.getCategory(req.params.id, { includeInactive })));
};
const getAdminCategory = (req, res) => getCategory(req, res, true);

const createCategory = (req, res) => {
    const body = req.body ?? {};
    const error = validateBody(body, categoryFields, ["categoryname"]);
    if (error) return sendApiError(res, 400, error);
    const textError = validateOptionalText(body, { categoryname: 80, slug: 100, description: 1000, image: 2000 });
    if (textError) return sendApiError(res, 400, textError);
    const numericError = validateNumericFields(body, { sortorder: { min: 0, max: 100000, integer: true } });
    if (numericError) return sendApiError(res, 400, numericError);
    return run(res, "Failed to create category", async () => sendApiResponse(res, 201, "Category created successfully", await catalogService.createCategory(body)));
};

const updateCategory = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid category id");
    const body = req.body ?? {};
    const error = validateBody(body, categoryFields);
    if (error) return sendApiError(res, 400, error);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one category field is required");
    const textError = validateOptionalText(body, { categoryname: 80, slug: 100, description: 1000, image: 2000 });
    if (textError) return sendApiError(res, 400, textError);
    const numericError = validateNumericFields(body, { sortorder: { min: 0, max: 100000, integer: true } });
    if (numericError) return sendApiError(res, 400, numericError);
    return run(res, "Failed to update category", async () => sendApiResponse(res, 200, "Category updated successfully", await catalogService.updateCategory(req.params.id, body)));
};

const setCategoryActive = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid category id");
    const error = validateActiveBody(req.body);
    if (error) return sendApiError(res, 400, error);
    return run(res, "Failed to update category status", async () => sendApiResponse(res, 200, "Category status updated successfully", await catalogService.setCategoryActive(req.params.id, req.body.isActive)));
};

const deleteCategory = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid category id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Category deletion does not accept a payload");
    return run(res, "Failed to delete category", async () => sendApiResponse(res, 200, "Category archived successfully", await catalogService.deleteCategory(req.params.id)));
};

const listServices = (req, res) => {
    const query = parseListQuery(req, res);
    if (!query) return;
    if (req.query.categoryId && !validId(req.query.categoryId)) return sendApiError(res, 400, "Invalid categoryId");
    return run(res, "Failed to retrieve services", async () => sendApiResponse(res, 200, "Services retrieved successfully", await catalogService.listServices({ ...query, categoryId: req.query.categoryId })));
};

const listAdminServices = (req, res) => {
    const query = parseListQuery(req, res);
    if (!query) return;
    if (req.query.categoryId && !validId(req.query.categoryId)) return sendApiError(res, 400, "Invalid categoryId");
    return run(res, "Failed to retrieve services", async () => sendApiResponse(res, 200, "Services retrieved successfully", await catalogService.listServices({ ...query, categoryId: req.query.categoryId, includeInactive: true })));
};

const getService = (req, res, includeInactive = false) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid service id");
    return run(res, "Failed to retrieve service", async () => sendApiResponse(res, 200, "Service retrieved successfully", await catalogService.getService(req.params.id, { includeInactive })));
};
const getAdminService = (req, res) => getService(req, res, true);

const createService = (req, res) => {
    const body = req.body ?? {};
    const error = validateBody(body, serviceFields, ["servicename", "category"]);
    if (error) return sendApiError(res, 400, error);
    if (body.startingPrice !== undefined && body.staringPrice !== undefined) return sendApiError(res, 400, "Use startingPrice; do not send both price field names");
    if (body.category && !validId(body.category)) return sendApiError(res, 400, "A valid category id is required");
    const textError = validateOptionalText(body, { servicename: 120, slug: 140, description: 3000, image: 2000 });
    if (textError) return sendApiError(res, 400, textError);
    const numericError = validateNumericFields(body, {
        sortorder: { min: 0, max: 100000, integer: true },
        startingPrice: { min: 0, max: 100000000 },
        staringPrice: { min: 0, max: 100000000 },
        durationMinutes: { min: 15, max: 1440, integer: true },
        warrantyDays: { min: 0, max: 3650, integer: true },
    });
    if (numericError) return sendApiError(res, 400, numericError);
    return run(res, "Failed to create service", async () => sendApiResponse(res, 201, "Service created successfully", await catalogService.createService(body)));
};

const updateService = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid service id");
    const body = req.body ?? {};
    const error = validateBody(body, serviceFields);
    if (error) return sendApiError(res, 400, error);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one service field is required");
    if (body.startingPrice !== undefined && body.staringPrice !== undefined) return sendApiError(res, 400, "Use startingPrice; do not send both price field names");
    if (body.category && !validId(body.category)) return sendApiError(res, 400, "A valid category id is required");
    const textError = validateOptionalText(body, { servicename: 120, slug: 140, description: 3000, image: 2000 });
    if (textError) return sendApiError(res, 400, textError);
    const numericError = validateNumericFields(body, {
        sortorder: { min: 0, max: 100000, integer: true },
        startingPrice: { min: 0, max: 100000000 },
        staringPrice: { min: 0, max: 100000000 },
        durationMinutes: { min: 15, max: 1440, integer: true },
        warrantyDays: { min: 0, max: 3650, integer: true },
    });
    if (numericError) return sendApiError(res, 400, numericError);
    return run(res, "Failed to update service", async () => sendApiResponse(res, 200, "Service updated successfully", await catalogService.updateService(req.params.id, body)));
};

const setServiceActive = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid service id");
    const error = validateActiveBody(req.body);
    if (error) return sendApiError(res, 400, error);
    return run(res, "Failed to update service status", async () => sendApiResponse(res, 200, "Service status updated successfully", await catalogService.setServiceActive(req.params.id, req.body.isActive)));
};

const deleteService = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid service id");
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Service deletion does not accept a payload");
    return run(res, "Failed to delete service", async () => sendApiResponse(res, 200, "Service archived successfully", await catalogService.deleteService(req.params.id)));
};

module.exports = { listCategories, listAdminCategories, getCategory, getAdminCategory, createCategory, updateCategory, setCategoryActive, deleteCategory, listServices, listAdminServices, getService, getAdminService, createService, updateService, setServiceActive, deleteService };
