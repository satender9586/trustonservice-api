const express = require("express");
const router = express.Router();
const { createLead, getAllLeads, updateLead, updateLeadStatus, deleteLead } = require("../controllers/lead.controller");
const authMiddleware = require("../middlewares/auth.middleware");

router.post("/create-lead", createLead);
router.get("/", authMiddleware, getAllLeads);
router.patch("/:id", authMiddleware, updateLead);
router.patch("/:id/status", authMiddleware, updateLeadStatus);
router.put("/:id", authMiddleware, updateLead);
router.delete("/:id", authMiddleware, deleteLead);

module.exports = router;
