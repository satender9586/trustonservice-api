const mongoose = require("mongoose");

const AssignmentSchema = new mongoose.Schema(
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
    action: { type: String, enum: ["assigned", "reassigned"], required: true },
    note: { type: String, trim: true, maxlength: 500 },
    response: {
      type: String,
      enum: ["pending", "accepted", "rejected", "reassigned", "cancelled"],
      default: "pending",
    },
    responseReason: { type: String, trim: true, maxlength: 500 },
    respondedAt: Date,
    assignedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const EmployeeFeedbackSchema = new mongoose.Schema(
  {
    rating: { type: Number, required: true, min: 1, max: 5 },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 1000,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const BookingStatusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "assigned",
        "accepted",
        "on_the_way",
        "inprogress",
        "completed",
        "closed",
        "cancelled",
      ],
      required: true,
    },
    message: { type: String, trim: true, maxlength: 500 },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const AdditionalItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 500 },
  quantity: { type: Number, required: true, min: 0.01, max: 1000 },
  unitPrice: { type: Number, required: true, min: 0, max: 10000000 },
  lineTotal: { type: Number, required: true, min: 0 },
  customerApproved: {
    type: Boolean,
    required: true,
    validate: {
      validator: (value) => value === true,
      message: "Customer approval is required before adding a charge",
    },
  },
  approvalNote: {
    type: String,
    required: true,
    trim: true,
    minlength: 5,
    maxlength: 500,
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  addedByRole: {
    type: String,
    enum: ["admin", "manager", "employee"],
    required: true,
  },
  addedAt: { type: Date, default: Date.now },
});

const WorkPhotoSchema = new mongoose.Schema({
  kind: { type: String, enum: ["before", "after"], required: true },
  url: { type: String, required: true, trim: true, maxlength: 2000 },
  caption: { type: String, trim: true, maxlength: 500 },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  addedAt: { type: Date, default: Date.now },
}, { _id: true });

const BookingSchema = mongoose.Schema(
  {
    booking: {
      type: String,
      unique: true,
    },
    lead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lead",
      unique: true,
      sparse: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignments: { type: [AssignmentSchema], default: [] },
    statusHistory: { type: [BookingStatusHistorySchema], default: [] },
    complaints: [{ type: mongoose.Schema.Types.ObjectId, ref: "Complaint" }],
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },
    customerReview: { type: mongoose.Schema.Types.ObjectId, ref: "Review", default: null },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    customerAddressId: { type: mongoose.Schema.Types.ObjectId, default: null },
    scheduleAt: { type: Date, required: true },
    baseAmount: { type: Number, min: 0 },
    amount: { type: Number, min: 0, default: 0 },
    paidamount: { type: Number, min: 0, default: 0 },
    paymentStatus: { type: String, enum: ["unpaid", "partial", "paid"], default: "unpaid" },
    additionalItems: { type: [AdditionalItemSchema], default: [] },
    workPhotos: { type: [WorkPhotoSchema], default: [] },
    priceFinalized: { type: Boolean, default: false },
    priceFinalizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    priceFinalizedAt: Date,
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "assigned",
        "accepted",
        "on_the_way",
        "inprogress",
        "completed",
        "closed",
        "cancelled",
      ],
      default: "pending",
    },
    servicename: { type: String, trim: true },
    completedAt: Date,
    completionNotes: { type: String, trim: true, maxlength: 2000 },
    warrantyUntil: Date,
    customerFeedback: { type: EmployeeFeedbackSchema, default: null },
    warranty: Date,
    notes: { type: String, trim: true, maxlength: 2000 },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

BookingSchema.pre("validate", function setBookingNumber() {
  if (!this.booking)
    this.booking = `BK-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  if (this.isNew && this.statusHistory.length === 0)
    this.statusHistory.push({
      status: this.status,
      message: "Booking created",
    });
  if (this.baseAmount !== undefined && this.amount < this.baseAmount)
    this.invalidate(
      "amount",
      "Total amount cannot be lower than the starting quote",
    );
  if (this.paidamount > this.amount)
    this.invalidate(
      "paidamount",
      "Paid amount cannot exceed the booking amount",
    );
});

BookingSchema.index({ isDeleted: 1, status: 1, scheduleAt: 1 });
BookingSchema.pre(/^find/, function excludeDeleted() { if (!this.getOptions().includeDeleted && this.getQuery().isDeleted === undefined) this.where({ isDeleted: { $ne: true } }); });
BookingSchema.pre("aggregate", function excludeDeletedFromAggregate() { if (!this.options.includeDeleted) this.pipeline().unshift({ $match: { isDeleted: { $ne: true } } }); });

module.exports = mongoose.model("Booking", BookingSchema);
