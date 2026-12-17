const { sendApiError } = require('../utils/responseHandler');
const { verifyAuthToken } = require('../utils/Tokens');
const User = require("../models/user.model");
const AuditEvent = require("../models/audit-event.model");

const authMiddleware = async (req, res, next) => {
    const cookieToken = req.cookies?.accessToken;
    const bearerToken = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : undefined;
    const token = cookieToken || bearerToken;
       
    try {
        if(!token){
            return sendApiError(res, 401, "Unauthorized", ["Access token not found"]);
        }

        // verify the token 
        const decoded = await verifyAuthToken(token);
        const user = await User.findById(decoded.id).select("email role isActive mustChangePassword");
        if (!user || user.isActive === false) return sendApiError(res, 401, "Account is unavailable");
        req.user = { id: String(user._id), email: user.email, role: user.role, mustChangePassword: user.mustChangePassword };
        if (user.mustChangePassword && !req.path.endsWith("/change-password") && !req.path.endsWith("/logout")) {
            return sendApiError(res, 403, "Change your temporary password before continuing");
        }
        if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
            res.once("finish", () => {
                if (res.statusCode < 200 || res.statusCode >= 300) return;
                void AuditEvent.create({ actor: user._id, actorRole: user.role, action: req.method, route: req.originalUrl.split("?")[0].slice(0, 300), entityId: req.params?.id, statusCode: res.statusCode, ip: req.ip }).catch((auditError) => console.error("Audit event write failed:", auditError.message));
            });
        }
        next();
    }
    catch (error) {
        return sendApiError(res, 401, "Unauthorized", [error.message]);
    }
}

module.exports = authMiddleware;
