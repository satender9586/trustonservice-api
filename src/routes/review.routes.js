const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const {
    createReview,
    submitPublicReview,
    getPublicReviewStatus,
    updatePublicReview,
    updateOwnReview,
    listReviewableBookings,
    listOwnReviews,
    listPublicReviews,
    publicSummary,
    listReviews,
    getReview,
    moderateReview,
    respondToReview,
} = require("../controllers/review.controller");

const router = express.Router();
router.get("/public/summary", publicSummary);
router.get("/public", listPublicReviews);
router.post("/intake", submitPublicReview);
router.post("/intake/status", getPublicReviewStatus);
router.patch("/intake", updatePublicReview);
router.use(authMiddleware);

router.get("/mine/reviewable-bookings", authorizeRoles("customer"), listReviewableBookings);
router.get("/mine", authorizeRoles("customer"), listOwnReviews);
router.post("/", authorizeRoles("customer"), createReview);
router.patch("/:id", authorizeRoles("customer"), updateOwnReview);

router.use(authorizeRoles("admin", "manager"));
router.get("/", listReviews);
router.get("/:id", getReview);
router.patch("/:id/moderation", moderateReview);
router.post("/:id/response", respondToReview);

module.exports = router;
