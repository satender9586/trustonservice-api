const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const {
    listMyComplaints,
    getMyComplaint,
    updateMyComplaintStatus,
    addMyComplaintNote,
} = require("../controllers/complient.controller");
const {
    getMyJobs,
    getMyJobById,
    acceptJob,
    rejectJob,
    addEmployeePriceItem,
    finalizeEmployeePrice,
    updateJobStatus,
    addCustomerFeedback,
} = require("../controllers/employee.controller");

const router = express.Router();

router.use(authMiddleware);
router.get("/complaints", authorizeRoles("employee"), listMyComplaints);
router.get("/complaints/:id", authorizeRoles("employee"), getMyComplaint);
router.patch("/complaints/:id/status", authorizeRoles("employee"), updateMyComplaintStatus);
router.post("/complaints/:id/notes", authorizeRoles("employee"), addMyComplaintNote);
router.get("/jobs", getMyJobs);
router.get("/jobs/:id", getMyJobById);
router.post("/jobs/:id/accept", acceptJob);
router.post("/jobs/:id/reject", rejectJob);
router.post("/jobs/:id/items", addEmployeePriceItem);
router.post("/jobs/:id/finalize-price", finalizeEmployeePrice);
router.patch("/jobs/:id/status", updateJobStatus);
router.post("/jobs/:id/feedback", addCustomerFeedback);

module.exports = router;
