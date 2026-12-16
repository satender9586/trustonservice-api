const express = require("express");
const router = express.Router();
const { userRegister , userLogin, userLogout, refreshToken, changePassword} = require("../controllers/auth.contollers");
const authMiddleware = require("../middlewares/auth.middleware");

router.post("/register",userRegister)
router.post("/login",userLogin)
router.post("/logout", authMiddleware, userLogout)
router.post("/refresh-token",authMiddleware, refreshToken)
router.post("/change-password", authMiddleware, changePassword)

module.exports = router;
