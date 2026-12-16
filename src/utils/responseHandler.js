const ApiError = require("./ApiError");
const ApiResponse = require("./ApiResponse");

const sendApiResponse = (res, statusCode, message, data = {}) => {
    return res.status(statusCode).json(new ApiResponse(statusCode, message, data));
};

const sendApiError = (res, statusCode, message, details = []) => {
    return res.status(statusCode).json(new ApiError(statusCode, message, details));
};

const handleApiError = (res, error, fallbackMessage = "Request failed") => {
    if (error?.code === 11000) {
        const conflictingValues = Object.values(error.keyValue ?? {});
        return sendApiError(res, 409, "A record with these unique values already exists", conflictingValues);
    }

    if (["ValidationError", "CastError"].includes(error?.name)) {
        return sendApiError(res, 400, "Request data is invalid", [error.message]);
    }

    const candidateStatus = error?.statusCode ?? error?.status;
    const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus < 600 ? candidateStatus : 500;
    const message = statusCode < 500 && error?.message ? error.message : fallbackMessage;
    const details = statusCode < 500 ? (error.error ?? error.details ?? []) : [];
    return sendApiError(res, statusCode, message, details);
};

const asyncHandler = (handler) => (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
};

module.exports = { sendApiResponse, sendApiError, handleApiError, asyncHandler };
