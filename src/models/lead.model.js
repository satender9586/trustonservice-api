const mongoose = require("mongoose");

const StatusHistorySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ["new", "contacted", "qualified", "confirmed", "lost"],
    required: true,
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },
  changedby: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  date: {
    type: Date,
    default: Date.now,
  },
});

const FollowUpSchema = new mongoose.Schema({
  note: { type: String, required: true, trim: true, minlength: 2, maxlength: 1000 },
  nextFollowUpAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  createdAt: { type: Date, default: Date.now },
});

const LeadSchema = new mongoose.Schema({
  firstname: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 40,
  },
  lastname: {
    type: String,
    trim: true,
    maxlength: 40,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please provide a valid email address"],
  },
  phone: {
    type: String,
    required: true,
    trim: true,
    maxlength: 40,
  },
  status: {
    type: String,
    enum: ["new", "contacted", "qualified", "confirmed", "lost"],
    default: "new",
  },
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Category",
    required: true,
  },
  services: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Service",
    required: true,
  },
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    default: null,
  },
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    default: null,
    index: true,
  },
  statushistory: { type: [StatusHistorySchema], default: [] },
  followUps: { type: [FollowUpSchema], default: [] },
  lostReason: { type: String, trim: true, maxlength: 1000, default: null },
  isDeleted: { type: Boolean, default: false, index: true },
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
}, { timestamps: true });

LeadSchema.index({ isDeleted: 1, status: 1, createdAt: -1 });
LeadSchema.pre(/^find/, function excludeDeleted() { if (!this.getOptions().includeDeleted && this.getQuery().isDeleted === undefined) this.where({ isDeleted: { $ne: true } }); });
LeadSchema.pre("aggregate", function excludeDeletedFromAggregate() { if (!this.options.includeDeleted) this.pipeline().unshift({ $match: { isDeleted: { $ne: true } } }); });

module.exports = mongoose.model("Lead", LeadSchema);
