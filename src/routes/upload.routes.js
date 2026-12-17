const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const { uploadFile } = require("../controllers/upload.controller");
const router = express.Router();
router.post("/", authMiddleware, authorizeRoles("admin", "manager", "employee"), uploadFile);
module.exports = router;
