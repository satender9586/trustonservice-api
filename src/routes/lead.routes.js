const express = require("express");
const router = express.Router();
const { createLead, getAllLeads, updateLead, updateLeadStatus, addLeadFollowUp, deleteLead, restoreLead } = require("../controllers/lead.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const { validateRequest } = require("../validators/request-schema");

router.post("/create-lead", createLead);
router.use(authMiddleware, authorizeRoles("admin", "manager"));
router.get("/", getAllLeads);
router.patch("/:id", updateLead);
router.patch("/:id/status", updateLeadStatus);
router.post("/:id/follow-ups", validateRequest({ body: { note: { type: "string", required: true, min: 2, max: 1000 }, nextFollowUpAt: { type: "string", max: 40 } } }), addLeadFollowUp);
router.put("/:id", updateLead);
router.delete("/:id", deleteLead);
router.post("/:id/restore", restoreLead);

module.exports = router;
