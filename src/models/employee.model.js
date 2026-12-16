const mongoose = require("mongoose");

const EmergencyContactSchema = new mongoose.Schema({
    name: { type: String, trim: true, maxlength: 100 },
    relationship: { type: String, trim: true, maxlength: 50 },
    phone: { type: String, trim: true, maxlength: 40 },
}, { _id: false });

const CertificationSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    issuer: { type: String, trim: true, maxlength: 120 },
    credentialId: { type: String, trim: true, maxlength: 120 },
    expiresAt: Date,
    documentUrl: { type: String, trim: true, maxlength: 1000 },
}, { _id: true });

const AvailabilitySchema = new mongoose.Schema({
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    isWorkingDay: { type: Boolean, default: true },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
}, { _id: false });

const BlockedDateSchema = new mongoose.Schema({
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    reason: { type: String, trim: true, maxlength: 250 },
}, { _id: false });

const EmploymentHistorySchema = new mongoose.Schema({
    status: { type: String, enum: ["active", "inactive", "on_leave", "suspended"], required: true },
    message: { type: String, trim: true, maxlength: 500 },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    changedAt: { type: Date, default: Date.now },
}, { _id: false });

const EmployeeStatsSchema = new mongoose.Schema({
    totalAssigned: { type: Number, default: 0, min: 0 },
    totalAccepted: { type: Number, default: 0, min: 0 },
    totalRejected: { type: Number, default: 0, min: 0 },
    totalCompleted: { type: Number, default: 0, min: 0 },
}, { _id: false });

const EmployeeSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    employeeCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    jobTitle: { type: String, trim: true, maxlength: 100 },
    department: { type: String, trim: true, maxlength: 100 },
    employmentType: { type: String, enum: ["full_time", "part_time", "contract"], default: "full_time" },
    employmentStatus: { type: String, enum: ["active", "inactive", "on_leave", "suspended"], default: "active", index: true },
    employmentHistory: { type: [EmploymentHistorySchema], default: [] },
    availability: { type: String, enum: ["available", "busy", "offline"], default: "available", index: true },
    dateOfJoining: { type: Date, default: Date.now },
    dateOfBirth: Date,
    gender: { type: String, enum: ["female", "male", "non_binary", "prefer_not_to_say"] },
    address: { type: String, trim: true, maxlength: 500 },
    emergencyContact: { type: EmergencyContactSchema, default: () => ({}) },
    skills: [{ type: mongoose.Schema.Types.ObjectId, ref: "Service" }],
    serviceAreas: [{ type: String, trim: true, maxlength: 100 }],
    profilePhotoUrl: { type: String, trim: true, maxlength: 1000 },
    certifications: { type: [CertificationSchema], default: [] },
    weeklyAvailability: {
        type: [AvailabilitySchema],
        default: () => [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, isWorkingDay: true, startTime: "09:00", endTime: "18:00" })),
    },
    blockedDates: { type: [BlockedDateSchema], default: [] },
    internalNotes: { type: String, trim: true, maxlength: 2000 },
    stats: { type: EmployeeStatsSchema, default: () => ({}) },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

EmployeeSchema.pre("validate", function seedEmploymentHistory() {
    if (this.isNew && this.employmentHistory.length === 0) this.employmentHistory.push({ status: this.employmentStatus, message: "Employee profile created", changedBy: this.createdBy });
});

EmployeeSchema.pre("validate", function setEmployeeCode() {
    if (!this.employeeCode) this.employeeCode = `EMP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
});

module.exports = mongoose.model("Employee", EmployeeSchema);
