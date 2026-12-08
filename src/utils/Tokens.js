const jsonwebToken = require("jsonwebtoken");

const generateAuthToken = async (user) => {
  try {
    const payload = {
      id: user._id,
      email: user.email,
      role: user.role,
    };
    return jsonwebToken.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h"});
  } catch (error) {
    throw new Error("Failed to generate auth token");
  }
};

const generateRefreshToken = async (user) => {
    try{
        const payload = {
            id: user._id,
            email: user.email,
            role: user.role,
        };
        return jsonwebToken.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: "7d"});

    }catch (error){
        throw new Error("Failed to generate refresh token");
    }
}


const verifyAuthToken = async (token) => {
    try{
        return jsonwebToken.verify(token, process.env.JWT_SECRET);
    }catch (error){
        throw new Error("Invalid auth token OR token expired");
    }
}

const verifyRefreshToken = async (token) => {
    try{
        return jsonwebToken.verify(token, process.env.JWT_REFRESH_SECRET);
    }catch (error){
        throw new Error("Invalid refresh token");
    }
}

const decodeToken = async (token) => {
    try{
        return jsonwebToken.decode(token);
    }catch (error){
        throw new Error("Failed to decode token");
    }   
}


const generateAuthTokenWithRefreshToken = async (user) => {
    try {
        const accessToken = await generateAuthToken(user);
        const refreshToken = await generateRefreshToken(user);
        return { accessToken, refreshToken };
    }catch ( error ){
        throw new Error("Faile to generate token auth and refresh")
    }
}

module.exports = {
  generateAuthToken,
  generateRefreshToken,
  verifyAuthToken,
  verifyRefreshToken,
  generateAuthTokenWithRefreshToken
};