const ApiError = require('../utils/ApiError');
const { verifyAuthToken } = require('../utils/Tokens');

const authMiddleware = async (req, res, next) => {
    const token = req.cookies.token.accessToken || req.headers.authorization?.split(' ')[1];
       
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