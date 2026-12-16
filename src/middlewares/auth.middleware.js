const ApiError = require('../utils/ApiError');
const { verifyAuthToken } = require('../utils/Tokens');

const authMiddleware = async (req, res, next) => {
    const cookieToken = req.cookies?.accessToken;
    const bearerToken = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : undefined;
    const token = cookieToken || bearerToken;
       
    try {
        if(!token){
            return res.status(401).json(new ApiError(401, "Unauthorized", ["Access token not found"]));
        }

        // verify the token 
        const decoded = await verifyAuthToken(token);
        
        req.user = decoded;
        next();
    }
    catch (error) {
        return res.status(401).json(new ApiError(401, "Unauthorized", [error.message]));
    }
}

module.exports = authMiddleware;