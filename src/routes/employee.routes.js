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
    getMyHome,
    getMyJobById,
    acceptJob,
    rejectJob,
    addEmployeePriceItem,
    finalizeEmployeePrice,
    updateJobStatus,
    addCustomerFeedback,
    addWorkPhoto,
    collectPayment,
} = require("../controllers/employee.controller");

const router = express.Router();

router.use(authMiddleware);
router.get("/complaints", authorizeRoles("employee"), listMyComplaints);
router.get("/complaints/:id", authorizeRoles("employee"), getMyComplaint);
router.patch("/complaints/:id/status", authorizeRoles("employee"), updateMyComplaintStatus);
router.post("/complaints/:id/notes", authorizeRoles("employee"), addMyComplaintNote);
router.get("/home", authorizeRoles("employee"), getMyHome);
router.get("/jobs", authorizeRoles("employee"), getMyJobs);
router.get("/jobs/:id", authorizeRoles("employee"), getMyJobById);
router.post("/jobs/:id/accept", authorizeRoles("employee"), acceptJob);
router.post("/jobs/:id/reject", authorizeRoles("employee"), rejectJob);
router.post("/jobs/:id/items", authorizeRoles("employee"), addEmployeePriceItem);
router.post("/jobs/:id/finalize-price", authorizeRoles("employee"), finalizeEmployeePrice);
router.patch("/jobs/:id/status", authorizeRoles("employee"), updateJobStatus);
router.post("/jobs/:id/feedback", authorizeRoles("employee"), addCustomerFeedback);
router.post("/jobs/:id/photos", authorizeRoles("employee"), addWorkPhoto);
router.post("/jobs/:id/payment", authorizeRoles("employee"), collectPayment);

module.exports = router;
