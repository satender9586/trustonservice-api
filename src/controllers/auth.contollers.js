const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const { UserSchema } = require("../models/user.model");
const { hashPasswordGenerator , comparePassword } = require("../utils/HashPasswordGenerator");
const { generateAuthTokenWithRefreshToken } = require("../utils/Tokens")
const bcrypt = require("bcrypt");


// user register 
const userRegister = async (req, res) => {
    const { firstname, lastname, email, password, phone, role } = req.body;
    const roleValue = role ? role.toLowerCase() : "customer";
     
    try {

        const isAllFieldsPresent = [firstname, email, password, phone].every(field => field && field.toLowerCase().trim() != "")

        if(!isAllFieldsPresent){
            return res.status(400).json(new ApiError(400, "All fields are required", []));
        }

        // check if user alrady exists
        const existingUser = await UserSchema.findOne({email});

        if(existingUser){
            return res.status(409).json(new ApiError(409, "User already exists", [existingUser.email]));
        }

        // has password

        const hashPassword = await hashPasswordGenerator(password);

        const user = new UserSchema({
            firstname,
            lastname,
            email,
            password:hashPassword,
            phone,
            role: roleValue
        });

        const savedUser = await user.save();
        return res.status(201).json(new ApiResponse(201, "User registered successfully", savedUser));


    } catch (error) {
        return res.status(400).json(new ApiError(400, "Failed to register user", [error.message]));
    }
}

// login user
const userLogin = async (req, res) => {
    const {email, password} = req.body;
    try {
        const isAllFieldsPresent = [email, password].every(field => field && field.toLowerCase().trim() != "")
        
        if(!isAllFieldsPresent){
            return res.status(400).json(new ApiError(400, "Email and password are required", []));
        }

        const user = await UserSchema.findOne({email});
        if(!user){
            return res.status(404).json(new ApiError(404, "User not found", []));
        }

        // validate password
        const isPasswordValid = await comparePassword(password, user.password);
        if(!isPasswordValid){
            return res.status(401).json(new ApiError(401, "Invalid password", []));
        }

        // generate tokens 
        const { accessToken, refreshToken } = await generateAuthTokenWithRefreshToken(user)

        // set refresh token in cookie
        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "strict",
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        // set access token in cookie
        res.cookie("accessToken", accessToken, {
            httpOnly: true,
            secure: true,
            sameSite: "strict",
            maxAge: 1 * 60 * 60 * 1000 // 1 hour
        });

        return res.status(200).json(new ApiResponse(200, "User logged in successfully", user));

    }catch (error){
        return res.status(400).json(new ApiError(400, "Failed to login user", [error.message]));
    }

}

// logout user
const userLogout = async (req, res) =>{
    try {
        // clear the cookies
        res.clearCookie("refreshToken");
        res.clearCookie("accessToken");
        return res.status(200).json(new ApiResponse(200, "User logged out successfully", []));
    }
    catch(error){
        return res.status(400).json(new ApiError(400, "Failed to logout user", [error.message]));
    }
}

// refresh token
const refreshToken = async (req, res) => {
    const refreshToken = req.cookies.refreshToken;
    if(!refreshToken){
        return res.status(401).json(new ApiError(401, "Refresh token not found", []));
    }

    try {
        const { accessToken, refreshToken: newRefreshToken } = await generateAuthTokenWithRefreshToken(refreshToken);

        // set new refresh token in cookie
        res.cookie("refreshToken", newRefreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "strict",
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        // set new access token in cookie
        res.cookie("accessToken", accessToken, {
            httpOnly: true,
            secure: true,
            sameSite: "strict",
            maxAge: 1 * 60 * 60 * 1000 // 1 hour
        });

        return res.status(200).json(new ApiResponse(200, "Token refreshed successfully", []));
    } catch (error) {
        return res.status(400).json(new ApiError(400, "Failed to refresh token", [error.message]));
    }
}

module.exports = { userRegister, userLogin, userLogout, refreshToken };


