const express = require("express");
const router = express.Router();
const { UserRegister } = require("../controllers/auth.contollers");

router.post("/register",UserRegister)


module.exports = router;