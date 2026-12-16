const { sendApiError } = require("../utils/responseHandler");

const authorizeRoles = (...allowedRoles) => (req, res, next) => {
    if (!req.user) return sendApiError(res, 401, "Authentication is required");
    if (!allowedRoles.includes(req.user.role)) return sendApiError(res, 403, "You do not have permission to perform this action");
    return next();
};

module.exports = authorizeRoles;
