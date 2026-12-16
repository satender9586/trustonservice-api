const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const {
    createEmployee,
    listEmployees,
    getEmployee,
    updateEmployee,
    updateEmploymentStatus,
    resetEmployeePassword,
    getMyProfile,
    updateMyProfile,
    getMyReviews,
    getMyWorkHistory,
    getEmployeeWorkHistory,
    checkIn,
    checkOut,
    getMyAttendance,
    getEmployeeAttendance,
    listAvailableEmployees,
    getEmployeeRejects,
    updateMyAvailability,
} = require("../controllers/employee-management.controller");

const router = express.Router();
router.use(authMiddleware);

router.get("/me", authorizeRoles("employee"), getMyProfile);
router.patch("/me", authorizeRoles("employee"), updateMyProfile);
router.patch("/me/availability", authorizeRoles("employee"), updateMyAvailability);
router.get("/me/reviews", authorizeRoles("employee"), getMyReviews);
router.get("/me/work-history", authorizeRoles("employee"), getMyWorkHistory);
router.post("/me/attendance/check-in", authorizeRoles("employee"), checkIn);
router.post("/me/attendance/check-out", authorizeRoles("employee"), checkOut);
router.get("/me/attendance", authorizeRoles("employee"), getMyAttendance);

router.use(authorizeRoles("admin", "manager"));
router.post("/", createEmployee);
router.get("/", listEmployees);
router.get("/available", listAvailableEmployees);
router.get("/:id/work-history", getEmployeeWorkHistory);
router.get("/:id/attendance", getEmployeeAttendance);
router.get("/:id/rejects", getEmployeeRejects);
router.post("/:id/reset-password", resetEmployeePassword);
router.patch("/:id/status", updateEmploymentStatus);
router.get("/:id", getEmployee);
router.patch("/:id", updateEmployee);

module.exports = router;
