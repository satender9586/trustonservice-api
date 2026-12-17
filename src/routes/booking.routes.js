const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const {
    getEligibleLeads,
    createBookingFromLead,
    createBooking,
    confirmBooking,
    cancelBooking,
    closeBooking,
    getBookings,
    getBookingById,
    assignBooking,
    addBookingAdditionalItem,
    finalizeAdminBookingPrice,
    updateBooking,
    deleteBooking,
    restoreBooking,
} = require("../controllers/booking.controller");

const router = express.Router();

router.use(authMiddleware);
router.use(authorizeRoles("admin", "manager"));
router.get("/eligible-leads", getEligibleLeads);
router.post("/from-lead/:leadId", createBookingFromLead);
router.post("/", createBooking);
router.post("/:id/confirm", confirmBooking);
router.post("/:id/cancel", cancelBooking);
router.post("/:id/close", closeBooking);
router.get("/", getBookings);
router.get("/:id", getBookingById);
router.post("/:id/assign", assignBooking);
router.post("/:id/items", addBookingAdditionalItem);
router.post("/:id/finalize-price", finalizeAdminBookingPrice);
router.patch("/:id", updateBooking);
router.delete("/:id", deleteBooking);
router.post("/:id/restore", restoreBooking);

module.exports = router;
