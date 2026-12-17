const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");
const { hashPasswordGenerator, comparePassword } = require("../utils/HashPasswordGenerator");
const { generateAuthTokenWithRefreshToken, verifyRefreshToken } = require("../utils/Tokens");

const safeUser = (user) => {
    const data = user.toObject ? user.toObject() : { ...user };
    delete data.password;
    return data;
};

const registerUser = async ({ firstname, lastname, email, password, phone } = {}) => {
    const normalizedFirstName = typeof firstname === "string" ? firstname.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPhone = typeof phone === "string" ? phone.trim() : "";
    if (!normalizedFirstName || !normalizedEmail || typeof password !== "string" || !normalizedPhone) {
        throw new ApiError(400, "First name, email, password, and phone are required");
    }
    if (password.length < 8 || password.length > 72) throw new ApiError(400, "Password must contain 8–72 characters");

    const existingUser = await User.findOne({ $or: [{ email: normalizedEmail }, { phone: normalizedPhone }] });
    if (existingUser) throw new ApiError(409, "A user with this email or phone already exists");

    const user = await User.create({
        firstname: normalizedFirstName,
        lastname: typeof lastname === "string" ? lastname.trim() : undefined,
        email: normalizedEmail,
        password: await hashPasswordGenerator(password),
        phone: normalizedPhone,
        // Public registration cannot grant staff privileges.
        role: "customer",
    });
    return safeUser(user);
};

const getCurrentUser = async (userId) => {
    const user = await User.findOne({ _id: userId, isActive: { $ne: false } })
        .select("firstname lastname email phone role isActive mustChangePassword createdAt updatedAt")
        .lean();
    if (!user) throw new ApiError(404, "User account not found");
    return user;
};

const loginUser = async ({ email, password } = {}) => {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedEmail || typeof password !== "string" || !password) {
        throw new ApiError(400, "Email and password are required");
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !(await comparePassword(password, user.password))) {
        throw new ApiError(401, "Invalid email or password");
    }
    if (user.isActive === false) throw new ApiError(403, "This account has been deactivated");
    const tokens = await generateAuthTokenWithRefreshToken(user);
    return { user: safeUser(user), ...tokens };
};

const changeOwnPassword = async (userId, { currentPassword, newPassword } = {}) => {
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
        throw new ApiError(400, "Current password and new password are required");
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
        throw new ApiError(400, "New password must contain 8–72 characters");
    }
    const user = await User.findById(userId);
    if (!user || user.isActive === false) throw new ApiError(404, "Active user account not found");
    if (!(await comparePassword(currentPassword, user.password))) throw new ApiError(401, "Current password is incorrect");
    user.password = await hashPasswordGenerator(newPassword);
    user.mustChangePassword = false;
    await user.save();
    return true;
};

const refreshUserTokens = async (refreshToken) => {
    if (typeof refreshToken !== "string" || !refreshToken) throw new ApiError(401, "Refresh token not found");

    let decoded;
    try {
        decoded = await verifyRefreshToken(refreshToken);
    } catch (_error) {
        throw new ApiError(401, "Invalid or expired refresh token");
    }
    const user = await User.findById(decoded.id);
    if (!user || user.isActive === false) throw new ApiError(401, "User account is no longer available");
    return generateAuthTokenWithRefreshToken(user);
};

module.exports = { registerUser, loginUser, getCurrentUser, refreshUserTokens, changeOwnPassword };
