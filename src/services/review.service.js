const Review = require("../models/review.model");
const Booking = require("../models/booking.model");
const Customer = require("../models/customer.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");

const populateReview = (query) => query
    .populate("booking", "booking status completedAt scheduleAt")
    .populate("customer", "firstName lastname")
    .populate("submittedBy", "firstname lastname email")
    .populate("employee", "firstname lastname")
    .populate("service", "servicename")
    .populate("moderatedBy", "firstname lastname")
    .populate("respondedBy", "firstname lastname")
    .populate("history.actor", "firstname lastname role");

const normalizedPhone = (value) => String(value ?? "").replace(/\D/g, "");
const userCustomer = async (userId) => {
    const user = await User.findById(userId).select("email phone role");
    if (!user || user.role !== "customer") throw new ApiError(403, "Customer access is required");
    const customer = await Customer.findOne({ email: user.email, phone: user.phone });
    if (!customer) throw new ApiError(403, "Your account contact details do not match a customer profile");
    return { user, customer };
};

const getReviewableBookings = async (userId) => {
    const { customer } = await userCustomer(userId);
    const existingReviews = await Review.find({ customer: customer._id }).select("booking").lean();
    return Booking.find({ customer: customer._id, status: { $in: ["completed", "closed"] }, completedAt: { $ne: null }, customerReview: null, _id: { $nin: existingReviews.map((review) => review.booking) } })
        .populate("service", "servicename")
        .populate("assignedTo", "firstname lastname")
        .sort({ completedAt: -1 });
};

const persistReview = async ({ booking, customer, userId, rating, title, message, source }) => {
    if (!booking.assignedTo) throw new ApiError(409, "The completed booking has no employee linked for review");
    if (booking.customerReview || await Review.exists({ booking: booking._id })) throw new ApiError(409, "A review has already been submitted for this booking");
    const review = await Review.create({
        booking: booking._id,
        customer: customer._id,
        submittedBy: userId,
        employee: booking.assignedTo,
        service: booking.service,
        rating,
        title,
        message,
        source,
        status: "pending",
    });
    try {
        const [bookingLink, customerLink] = await Promise.all([
            Booking.updateOne({ _id: booking._id, status: { $in: ["completed", "closed"] }, customerReview: null }, { $set: { customerReview: review._id } }),
            Customer.updateOne({ _id: customer._id }, { $addToSet: { reviews: review._id } }),
        ]);
        if ((bookingLink.matchedCount ?? bookingLink.n) !== 1 || (customerLink.matchedCount ?? customerLink.n) !== 1) {
            throw new ApiError(409, "Review could not be linked to the booking and customer. Reload and retry.");
        }
    } catch (error) {
        await Promise.all([
            Booking.updateOne({ _id: booking._id, customerReview: review._id }, { $set: { customerReview: null } }).catch(() => {}),
            Customer.updateOne({ _id: customer._id }, { $pull: { reviews: review._id } }).catch(() => {}),
            Review.findByIdAndDelete(review._id).catch(() => {}),
        ]);
        throw error;
    }
    return populateReview(Review.findById(review._id));
};

const createReview = async ({ userId, bookingId, rating, title, message }) => {
    const { user, customer } = await userCustomer(userId);
    const booking = await Booking.findOne({ _id: bookingId, customer: customer._id, status: { $in: ["completed", "closed"] }, completedAt: { $ne: null } });
    if (!booking) throw new ApiError(404, "Completed booking for this customer was not found");
    return persistReview({ booking, customer, userId: user._id, rating, title, message, source: "customer_account" });
};

const createPublicReview = async ({ bookingNumber, phone, rating, title, message }) => {
    const booking = await Booking.findOne({ booking: String(bookingNumber ?? "").trim() }).populate("customer", "firstName lastname phone email");
    if (!booking || normalizedPhone(booking.customer?.phone) !== normalizedPhone(phone)) throw new ApiError(404, "No completed booking matched those details");
    if (!booking.completedAt || !["completed", "closed"].includes(booking.status)) throw new ApiError(409, "A review can only be submitted after the service is completed");
    if (!booking.customer) throw new ApiError(409, "Booking has no linked customer record");
    return persistReview({ booking, customer: booking.customer, rating, title, message, source: "customer_portal" });
};

const getPublicReviewStatus = async ({ bookingNumber, phone }) => {
    const booking = await Booking.findOne({ booking: String(bookingNumber ?? "").trim() }).populate("customer", "phone");
    if (!booking || normalizedPhone(booking.customer?.phone) !== normalizedPhone(phone)) throw new ApiError(404, "No review matched those booking details");
    const review = await Review.findOne({ booking: booking._id }).select("rating title message status businessResponse createdAt updatedAt");
    if (!review) throw new ApiError(404, "No review has been submitted for this booking");
    return review;
};

const updatePublicReview = async ({ bookingNumber, phone, rating, title, message }) => {
    const booking = await Booking.findOne({ booking: String(bookingNumber ?? "").trim() }).populate("customer", "phone");
    if (!booking || normalizedPhone(booking.customer?.phone) !== normalizedPhone(phone)) throw new ApiError(404, "No review matched those booking details");
    const review = await Review.findOneAndUpdate(
        { booking: booking._id, status: { $in: ["pending", "rejected"] }, source: "customer_portal" },
        {
            $set: { rating, title, message, status: "pending", moderatedBy: null, moderatedAt: null, moderationNote: null },
            $push: { history: { action: "edited", message: "Customer updated the review", actor: null } },
        },
        { new: true, runValidators: true },
    );
    if (!review) {
        const exists = await Review.exists({ booking: booking._id });
        throw new ApiError(exists ? 409 : 404, exists ? "Only pending or rejected public reviews can be edited" : "No review has been submitted for this booking");
    }
    return review;
};

const updateOwnReview = async ({ userId, reviewId, rating, title, message }) => {
    const { user } = await userCustomer(userId);
    const review = await Review.findOneAndUpdate(
        { _id: reviewId, submittedBy: user._id, status: { $in: ["pending", "rejected"] } },
        {
            $set: { rating, title, message, status: "pending", moderatedBy: null, moderatedAt: null, moderationNote: null },
            $push: { history: { action: "edited", message: "Customer edited the review", actor: user._id } },
        },
        { new: true, runValidators: true },
    );
    if (!review) {
        const exists = await Review.exists({ _id: reviewId, submittedBy: user._id });
        throw new ApiError(exists ? 409 : 404, exists ? "Only pending or rejected reviews can be edited" : "Review not found");
    }
    return populateReview(Review.findById(review._id));
};

const listOwnReviews = async (userId) => {
    const { user } = await userCustomer(userId);
    return populateReview(Review.find({ submittedBy: user._id }).sort({ createdAt: -1 }));
};

const listReviews = async ({ status, employeeId, serviceId, rating } = {}) => {
    const filter = {};
    if (status) filter.status = status;
    if (employeeId) filter.employee = employeeId;
    if (serviceId) filter.service = serviceId;
    if (rating) filter.rating = rating;
    return populateReview(Review.find(filter).sort({ createdAt: -1 }));
};

const getReview = async (reviewId) => {
    const review = await populateReview(Review.findById(reviewId));
    if (!review) throw new ApiError(404, "Review not found");
    return review;
};

const moderateReview = async (reviewId, status, actorId, moderationNote) => {
    const current = await Review.findById(reviewId).select("status");
    if (!current) throw new ApiError(404, "Review not found");
    const review = await Review.findOneAndUpdate(
        { _id: reviewId, status: current.status },
        {
            $set: { status, moderatedBy: actorId, moderatedAt: new Date(), moderationNote },
            $push: { history: { action: status, message: moderationNote ?? `Review ${status}`, actor: actorId } },
        },
        { new: true, runValidators: true },
    );
    if (!review) throw new ApiError(409, "Review changed while moderation was being saved. Reload and retry.");
    return populateReview(Review.findById(review._id));
};

const respondToReview = async (reviewId, actorId, businessResponse) => {
    const review = await Review.findOneAndUpdate(
        { _id: reviewId, status: "approved" },
        {
            $set: { businessResponse, respondedBy: actorId, respondedAt: new Date() },
            $push: { history: { action: "response", message: businessResponse, actor: actorId } },
        },
        { new: true, runValidators: true },
    );
    if (!review) {
        const exists = await Review.exists({ _id: reviewId });
        throw new ApiError(exists ? 409 : 404, exists ? "Only approved reviews can receive a business response" : "Review not found");
    }
    return populateReview(Review.findById(review._id));
};

const listPublicReviews = ({ serviceId, employeeId, limit = 20 } = {}) => {
    const filter = { status: "approved" };
    if (serviceId) filter.service = serviceId;
    if (employeeId) filter.employee = employeeId;
    return Review.find(filter)
        .select("employee service rating title message businessResponse respondedAt createdAt")
        .populate("employee", "firstname lastname")
        .populate("service", "servicename")
        .sort({ createdAt: -1 })
        .limit(limit);
};

const getPublicReviewSummary = async ({ serviceId, employeeId } = {}) => {
    const match = { status: "approved" };
    if (serviceId) match.service = serviceId;
    if (employeeId) match.employee = employeeId;
    const [summary] = await Review.aggregate([
        { $match: match },
        { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 }, fiveStars: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } }, fourStars: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } }, threeStars: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } }, twoStars: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } }, oneStar: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } } } },
    ]);
    return summary ? { averageRating: Math.round(summary.averageRating * 100) / 100, reviewCount: summary.reviewCount, distribution: { 5: summary.fiveStars, 4: summary.fourStars, 3: summary.threeStars, 2: summary.twoStars, 1: summary.oneStar } } : { averageRating: null, reviewCount: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } };
};

const listEmployeeReviews = (employeeId) => Review.find({ employee: employeeId, status: "approved" }).populate("booking", "booking completedAt").populate("service", "servicename").populate("customer", "firstName lastname").sort({ createdAt: -1 });

module.exports = { getReviewableBookings, createReview, createPublicReview, getPublicReviewStatus, updatePublicReview, updateOwnReview, listOwnReviews, listReviews, getReview, moderateReview, respondToReview, listPublicReviews, getPublicReviewSummary, listEmployeeReviews };
