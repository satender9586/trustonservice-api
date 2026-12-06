const express = require("express");
const router = express.Router();
const { UserRegister , UserLogin} = require("../controllers/auth.contollers");

router.post("/register",UserRegister)
router.post("/login",UserLogin)

module.exports = router;