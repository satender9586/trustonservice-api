const mongoose = require("mongoose");

const AddressSchema = new mongoose.Schema({
    label: { type: String, enum: ["home", "office", "other"], default: "home" },
    name: { type: String, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, maxlength: 40 },
    line: { type: String, required: true, trim: true, minlength: 3, maxlength: 250 },
    line2: { type: String, trim: true, maxlength: 250 },
    area: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    city: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    pincode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 80, default: "India" },
    landmark: { type: String, trim: true, maxlength: 150 },
    instructions: { type: String, trim: true, maxlength: 500 },
    address: { type: String, trim: true, maxlength: 1000 },
    location: {
        latitude: { type: Number, min: -90, max: 90 },
        longitude: { type: Number, min: -180, max: 180 },
    },
    isDefault: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { timestamps: true });

const EmployeeFeedbackSchema = new mongoose.Schema({
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
    message: { type: String, required: true, trim: true, minlength: 2, maxlength: 1000 },
    submittedAt: { type: Date, default: Date.now },
}, { _id: false });

const CustomerSchema = new mongoose.Schema({
    customerNumber: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
    firstName: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    lastname: { type: String, trim: true, maxlength: 80, default: "" },
    phone: { type: String, required: true, trim: true, minlength: 7, maxlength: 40 },
    phoneNormalized: { type: String, trim: true, index: true },
    email: { type: String, trim: true, maxlength: 254, lowercase: true, match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please provide a valid email address"] },
    address: { type: [AddressSchema], default: [] },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", default: null },
    leads: [{ type: mongoose.Schema.Types.ObjectId, ref: "Lead" }],
    allbookings: [{ type: mongoose.Schema.Types.ObjectId, ref: "Booking" }],
    complaints: [{ type: mongoose.Schema.Types.ObjectId, ref: "Complaint" }],
    reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: "Review" }],
    employeeFeedback: { type: [EmployeeFeedbackSchema], default: [] },
    notes: { type: String, trim: true, maxlength: 3000, default: "" },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
    source: { type: String, enum: ["website", "phone", "walk_in", "lead", "admin", "other"], default: "other" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    archivedWasActive: { type: Boolean, default: null },
    archivedAccountWasActive: { type: Boolean, default: null },
}, { timestamps: true });

CustomerSchema.pre("validate", function normalizeCustomer() {
    if (this.phone) {
        this.phone = this.phone.trim();
        this.phoneNormalized = this.phone.replace(/\D/g, "");
    }
    if (this.email) this.email = this.email.trim().toLowerCase();
    this.tags = [...new Set((this.tags ?? []).map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))];
    const defaults = this.address.filter((address) => address.isDefault);
    if (defaults.length > 1) this.invalidate("address", "Only one customer address can be the default");
    if (this.address.length && defaults.length === 0) this.address[0].isDefault = true;
});

CustomerSchema.pre("validate", function setCustomerNumber() {
    if (!this.customerNumber) this.customerNumber = `CU-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
});

CustomerSchema.index({ isDeleted: 1, isActive: 1, createdAt: -1 });
CustomerSchema.index({ phoneNormalized: 1, isDeleted: 1 });
CustomerSchema.index({ email: 1, isDeleted: 1 });

module.exports = mongoose.models.Customer || mongoose.model("Customer", CustomerSchema);
