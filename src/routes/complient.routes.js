const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const {
    intakeComplaint,
    createComplaint,
    listComplaints,
    getComplaint,
    assignComplaint,
    updateAdminStatus,
    addNote,
    closeComplaint,
    reopenComplaint,
} = require("../controllers/complient.controller");

const router = express.Router();

router.post("/intake", intakeComplaint);
router.use(authMiddleware, authorizeRoles("admin", "manager"));
router.post("/", createComplaint);
router.get("/", listComplaints);
router.get("/:id", getComplaint);
router.post("/:id/assign", assignComplaint);
router.patch("/:id/status", updateAdminStatus);
router.post("/:id/notes", addNote);
router.post("/:id/close", closeComplaint);
router.post("/:id/reopen", reopenComplaint);

module.exports = router;
