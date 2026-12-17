const jsonwebToken = require("jsonwebtoken");
const { validateEnv } = require("../config/env");
const getSecrets = () => validateEnv();

const generateAuthToken = async (user) => {
  try {
    const payload = {
      id: user._id,
      email: user.email,
      role: user.role,
    };
    return jsonwebToken.sign(payload, getSecrets().jwtSecret, { expiresIn: "1h"});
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
        return jsonwebToken.sign(payload, getSecrets().jwtRefreshSecret, { expiresIn: "7d"});

    }catch (error){
        throw new Error("Failed to generate refresh token");
    }
}


const verifyAuthToken = async (token) => {
    try{
        return jsonwebToken.verify(token, getSecrets().jwtSecret);
    }catch (error){
        throw new Error("Invalid auth token OR token expired");
    }
}

const verifyRefreshToken = async (token) => {
    try{
        return jsonwebToken.verify(token, getSecrets().jwtRefreshSecret);
    }catch (error){
        throw new Error("Invalid refresh token");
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