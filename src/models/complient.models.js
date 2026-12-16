const mongoose = require("mongoose");

const ComplaintHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: [
        "open",
        "in_progress",
        "escalated",
        "resolved",
        "closed",
        "reopened",
      ],
      required: true,
    },
    message: { type: String, trim: true, maxlength: 1000 },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const ComplaintAssignmentSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    note: { type: String, trim: true, maxlength: 500 },
    assignedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const ComplaintSchema = new mongoose.Schema(
  {
    complaintNumber: { type: String, unique: true },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 3000,
    },
    type: {
      type: String,
      enum: [
        "service_quality",
        "damage",
        "technician_behavior",
        "billing",
        "warranty",
        "other",
      ],
      default: "service_quality",
    },
    priority: {
      type: String,
      enum: ["low", "normal", "high", "urgent"],
      default: "normal",
    },
    status: {
      type: String,
      enum: [
        "open",
        "in_progress",
        "escalated",
        "resolved",
        "closed",
        "reopened",
      ],
      default: "open",
      index: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    assignments: { type: [ComplaintAssignmentSchema], default: [] },
    source: {
      type: String,
      enum: ["customer_portal", "admin", "phone"],
      default: "customer_portal",
    },
    resolution: { type: String, trim: true, maxlength: 3000 },
    resolvedAt: Date,
    closedAt: Date,
    reopenedAt: Date,
    history: { type: [ComplaintHistorySchema], default: [] },
  },
  { timestamps: true },
);

ComplaintSchema.pre("validate", function setComplaintNumber() {
  if (!this.complaintNumber)
    this.complaintNumber = `CP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  if (this.isNew && this.history.length === 0)
    this.history.push({ status: "open", message: "Complaint received" });
});

ComplaintSchema.index({ status: 1, priority: -1, createdAt: -1 });
ComplaintSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("Complaint", ComplaintSchema);
