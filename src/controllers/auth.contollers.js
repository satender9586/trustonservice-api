const { sendApiResponse, handleApiError } = require("../utils/responseHandler");
const { registerUser, loginUser, getCurrentUser, refreshUserTokens, changeOwnPassword } = require("../services/auth.service");

const isProduction = require("../config/env").parseEnv().isProduction;
const accessCookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 1000,
};
const refreshCookieOptions = {
    ...accessCookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
};
const clearCookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/",
};

const userRegister = async (req, res) => {
    try {
        const user = await registerUser(req.body);
        return sendApiResponse(res, 201, "User registered successfully", user);
    } catch (error) {
        return handleApiError(res, error, "Failed to register user");
    }
};

const userLogin = async (req, res) => {
    try {
        const { user, accessToken, refreshToken } = await loginUser(req.body);
        res.cookie("accessToken", accessToken, accessCookieOptions);
        res.cookie("refreshToken", refreshToken, refreshCookieOptions);
        return sendApiResponse(res, 200, "User logged in successfully", user);
    } catch (error) {
        return handleApiError(res, error, "Failed to login user");
    }
};

const getMe = async (req, res) => {
    try {
        const user = await getCurrentUser(req.user.id);
        return sendApiResponse(res, 200, "Current user retrieved successfully", user);
    } catch (error) {
        return handleApiError(res, error, "Failed to retrieve current user");
    }
};

const userLogout = (_req, res) => {
    res.clearCookie("accessToken", clearCookieOptions);
    res.clearCookie("refreshToken", clearCookieOptions);
    return sendApiResponse(res, 200, "User logged out successfully", []);
};

const refreshToken = async (req, res) => {
    try {
        const tokens = await refreshUserTokens(req.cookies?.refreshToken);
        res.cookie("accessToken", tokens.accessToken, accessCookieOptions);
        res.cookie("refreshToken", tokens.refreshToken, refreshCookieOptions);
        return sendApiResponse(res, 200, "Token refreshed successfully", []);
    } catch (error) {
        return handleApiError(res, error, "Failed to refresh token");
    }
};

const changePassword = async (req, res) => {
    try {
        await changeOwnPassword(req.user.id, req.body);
        return sendApiResponse(res, 200, "Password changed successfully", []);
    } catch (error) {
        return handleApiError(res, error, "Failed to change password");
    }
};

module.exports = { userRegister, userLogin, getMe, userLogout, refreshToken, changePassword };


