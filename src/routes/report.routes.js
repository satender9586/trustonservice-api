const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const { overview } = require("../controllers/report.controller");
const router = express.Router();
router.use(authMiddleware, authorizeRoles("admin", "manager"));
router.get("/overview", overview);
module.exports = router;
