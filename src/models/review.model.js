const mongoose = require("mongoose");

const ReviewHistorySchema = new mongoose.Schema({
    action: { type: String, enum: ["submitted", "edited", "approved", "rejected", "hidden", "response"], required: true },
    message: { type: String, trim: true, maxlength: 2000 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    occurredAt: { type: Date, default: Date.now },
}, { _id: false });

const ReviewSchema = new mongoose.Schema({
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: "Service", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    title: { type: String, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, minlength: 5, maxlength: 2000 },
    status: { type: String, enum: ["pending", "approved", "rejected", "hidden"], default: "pending", index: true },
    source: { type: String, enum: ["customer_account", "customer_portal"], default: "customer_account" },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    moderatedAt: Date,
    moderationNote: { type: String, trim: true, maxlength: 1000 },
    businessResponse: { type: String, trim: true, maxlength: 2000 },
    respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    respondedAt: Date,
    history: { type: [ReviewHistorySchema], default: [] },
}, { timestamps: true });

ReviewSchema.pre("validate", function seedReviewHistory() {
    if (this.isNew && this.history.length === 0) this.history.push({ action: "submitted", message: "Customer submitted the review", actor: this.submittedBy });
});

ReviewSchema.index({ status: 1, createdAt: -1 });
ReviewSchema.index({ employee: 1, status: 1, rating: 1 });

module.exports = mongoose.models.Review || mongoose.model("Review", ReviewSchema);
