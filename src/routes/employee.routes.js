const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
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
router.get("/jobs", getMyJobs);
router.get("/jobs/:id", getMyJobById);
router.post("/jobs/:id/accept", acceptJob);
router.post("/jobs/:id/reject", rejectJob);
router.post("/jobs/:id/items", addEmployeePriceItem);
router.post("/jobs/:id/finalize-price", finalizeEmployeePrice);
router.patch("/jobs/:id/status", updateJobStatus);
router.post("/jobs/:id/feedback", addCustomerFeedback);

module.exports = router;
