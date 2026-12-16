const mongoose = require("mongoose");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const reviewService = require("../services/review.service");

const statuses = new Set(["pending", "approved", "rejected", "hidden"]);
const validId = (id) => mongoose.isObjectIdOrHexString(id);
const run = (res, fallback, action) => action().catch((error) => handleApiError(res, error, fallback));

const validateReviewBody = (body, includeBooking = false) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return "A JSON object is required";
    if (includeBooking && !validId(body.bookingId)) return "A valid bookingId is required";
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return "Rating must be an integer from 1 to 5";
    if (typeof body.message !== "string" || body.message.trim().length < 5 || body.message.trim().length > 2000) return "Review message must contain 5–2000 characters";
    if (body.title !== undefined && (typeof body.title !== "string" || body.title.trim().length > 120)) return "Review title must contain at most 120 characters";
    return null;
};

const createReview = (req, res) => {
    const body = req.body ?? {};
    const error = validateReviewBody(body, true);
    if (error) return sendApiError(res, 400, error);
    const unknown = Object.keys(body).filter((key) => !["bookingId", "rating", "title", "message"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported review fields", unknown);
    return run(res, "Failed to submit review", async () => sendApiResponse(res, 201, "Review submitted for moderation", await reviewService.createReview({
        userId: req.user.id,
        bookingId: body.bookingId,
        rating: Number(body.rating),
        title: body.title?.trim(),
        message: body.message.trim(),
    })));
};

const submitPublicReview = (req, res) => {
    const body = req.body ?? {};
    if (typeof body.bookingNumber !== "string" || !body.bookingNumber.trim() || typeof body.phone !== "string" || !body.phone.trim()) return sendApiError(res, 400, "bookingNumber and registered phone are required");
    const error = validateReviewBody({ ...body, bookingId: undefined }, false);
    if (error) return sendApiError(res, 400, error);
    const unknown = Object.keys(body).filter((key) => !["bookingNumber", "phone", "rating", "title", "message"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported review fields", unknown);
    return run(res, "Failed to submit review", async () => sendApiResponse(res, 201, "Review submitted for moderation", await reviewService.createPublicReview({
        bookingNumber: body.bookingNumber.trim(), phone: body.phone.trim(), rating: Number(body.rating), title: body.title?.trim(), message: body.message.trim(),
    })));
};

const getPublicReviewStatus = (req, res) => {
    const { bookingNumber, phone } = req.body ?? {};
    if (typeof bookingNumber !== "string" || !bookingNumber.trim() || typeof phone !== "string" || !phone.trim()) return sendApiError(res, 400, "bookingNumber and registered phone are required");
    if (Object.keys(req.body ?? {}).some((key) => !["bookingNumber", "phone"].includes(key))) return sendApiError(res, 400, "Only bookingNumber and phone are supported");
    return run(res, "Failed to retrieve review status", async () => sendApiResponse(res, 200, "Review status retrieved successfully", await reviewService.getPublicReviewStatus({ bookingNumber: bookingNumber.trim(), phone: phone.trim() })));
};

const updatePublicReview = (req, res) => {
    const body = req.body ?? {};
    if (typeof body.bookingNumber !== "string" || !body.bookingNumber.trim() || typeof body.phone !== "string" || !body.phone.trim()) return sendApiError(res, 400, "bookingNumber and registered phone are required");
    const error = validateReviewBody(body);
    if (error) return sendApiError(res, 400, error);
    const unknown = Object.keys(body).filter((key) => !["bookingNumber", "phone", "rating", "title", "message"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported review fields", unknown);
    return run(res, "Failed to update public review", async () => sendApiResponse(res, 200, "Review updated and returned to moderation", await reviewService.updatePublicReview({ bookingNumber: body.bookingNumber.trim(), phone: body.phone.trim(), rating: Number(body.rating), title: body.title?.trim(), message: body.message.trim() })));
};

const updateOwnReview = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid review id");
    const body = req.body ?? {};
    const error = validateReviewBody(body);
    if (error) return sendApiError(res, 400, error);
    const unknown = Object.keys(body).filter((key) => !["rating", "title", "message"].includes(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported review fields", unknown);
    return run(res, "Failed to update review", async () => sendApiResponse(res, 200, "Review updated and returned to moderation", await reviewService.updateOwnReview({
        userId: req.user.id, reviewId: req.params.id, rating: Number(body.rating), title: body.title?.trim(), message: body.message.trim(),
    })));
};

const listReviewableBookings = (req, res) => run(res, "Failed to retrieve reviewable bookings", async () => sendApiResponse(
    res, 200, "Completed bookings available for review", await reviewService.getReviewableBookings(req.user.id),
));

const listOwnReviews = (req, res) => run(res, "Failed to retrieve your reviews", async () => sendApiResponse(
    res, 200, "Your reviews retrieved successfully", await reviewService.listOwnReviews(req.user.id),
));

const readFilters = (req, res) => {
    const { serviceId, employeeId } = req.query;
    if (serviceId && !validId(serviceId)) return sendApiError(res, 400, "Invalid serviceId");
    if (employeeId && !validId(employeeId)) return sendApiError(res, 400, "Invalid employeeId");
    return { serviceId, employeeId };
};

const listPublicReviews = (req, res) => {
    const filters = readFilters(req, res);
    if (!filters) return;
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return sendApiError(res, 400, "limit must be an integer from 1 to 100");
    return run(res, "Failed to retrieve reviews", async () => sendApiResponse(res, 200, "Approved reviews retrieved successfully", await reviewService.listPublicReviews({ ...filters, limit })));
};

const publicSummary = (req, res) => {
    const filters = readFilters(req, res);
    if (!filters) return;
    return run(res, "Failed to retrieve review summary", async () => sendApiResponse(res, 200, "Review summary retrieved successfully", await reviewService.getPublicReviewSummary(filters)));
};

const listReviews = (req, res) => {
    const { serviceId, employeeId } = req.query;
    if (serviceId && !validId(serviceId)) return sendApiError(res, 400, "Invalid serviceId");
    if (employeeId && !validId(employeeId)) return sendApiError(res, 400, "Invalid employeeId");
    if (req.query.status && !statuses.has(req.query.status)) return sendApiError(res, 400, "Invalid review status", [...statuses]);
    const rating = req.query.rating === undefined ? undefined : Number(req.query.rating);
    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return sendApiError(res, 400, "rating must be an integer from 1 to 5");
    return run(res, "Failed to retrieve reviews", async () => sendApiResponse(res, 200, "Reviews retrieved successfully", await reviewService.listReviews({ status: req.query.status, serviceId, employeeId, rating })));
};

const getReview = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid review id");
    return run(res, "Failed to retrieve review", async () => sendApiResponse(res, 200, "Review retrieved successfully", await reviewService.getReview(req.params.id)));
};

const moderateReview = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid review id");
    const body = req.body ?? {};
    if (!statuses.has(body.status) || body.status === "pending") return sendApiError(res, 400, "Status must be approved, rejected, or hidden");
    if (Object.keys(body).some((key) => !["status", "moderationNote"].includes(key))) return sendApiError(res, 400, "Only status and moderationNote are supported");
    const moderationNote = typeof body.moderationNote === "string" ? body.moderationNote.trim() : "";
    if (moderationNote.length > 1000) return sendApiError(res, 400, "Moderation note must be 1000 characters or fewer");
    return run(res, "Failed to moderate review", async () => sendApiResponse(res, 200, "Review moderation saved", await reviewService.moderateReview(req.params.id, body.status, req.user.id, moderationNote || undefined)));
};

const respondToReview = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid review id");
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => key !== "businessResponse")) return sendApiError(res, 400, "Only businessResponse is supported");
    const businessResponse = typeof body.businessResponse === "string" ? body.businessResponse.trim() : "";
    if (businessResponse.length < 5 || businessResponse.length > 2000) return sendApiError(res, 400, "Business response must contain 5–2000 characters");
    return run(res, "Failed to respond to review", async () => sendApiResponse(res, 200, "Business response saved", await reviewService.respondToReview(req.params.id, req.user.id, businessResponse)));
};

const getMyEmployeeReviews = (req, res) => run(res, "Failed to retrieve employee reviews", async () => sendApiResponse(
    res, 200, "Approved employee reviews retrieved successfully", await reviewService.listEmployeeReviews(req.user.id),
));

module.exports = { createReview, submitPublicReview, getPublicReviewStatus, updatePublicReview, updateOwnReview, listReviewableBookings, listOwnReviews, listPublicReviews, publicSummary, listReviews, getReview, moderateReview, respondToReview, getMyEmployeeReviews };
