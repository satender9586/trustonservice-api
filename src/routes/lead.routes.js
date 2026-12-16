const express = require("express");
const router = express.Router();
const { createLead, getAllLeads, updateLead, updateLeadStatus, deleteLead } = require("../controllers/lead.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");

router.post("/create-lead", createLead);
router.use(authMiddleware, authorizeRoles("admin", "manager"));
router.get("/", getAllLeads);
router.patch("/:id", updateLead);
router.patch("/:id/status", updateLeadStatus);
router.put("/:id", updateLead);
router.delete("/:id", deleteLead);

module.exports = router;
