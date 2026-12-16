const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const {
    getEligibleLeads,
    createBookingFromLead,
    createBooking,
    getBookings,
    getBookingById,
    assignBooking,
    updateBooking,
    deleteBooking,
} = require("../controllers/booking.controller");

const router = express.Router();

router.use(authMiddleware);
router.get("/eligible-leads", getEligibleLeads);
router.post("/from-lead/:leadId", createBookingFromLead);
router.post("/", createBooking);
router.get("/", getBookings);
router.get("/:id", getBookingById);
router.post("/:id/assign", assignBooking);
router.patch("/:id", updateBooking);
router.delete("/:id", deleteBooking);

module.exports = router;
