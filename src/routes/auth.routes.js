const express = require("express");
const router = express.Router();
const { UserRegister , UserLogin, UserLogout, RefreshToken} = require("../controllers/auth.contollers");
const authMiddleware = require("../middlewares/auth.middleware");

router.post("/register",UserRegister)
router.post("/login",UserLogin)
router.post("/logout", authMiddleware, UserLogout)
router.post("/refresh-token", RefreshToken)

module.exports = router;