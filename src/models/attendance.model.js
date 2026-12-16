const mongoose = require("mongoose");

const AttendanceSchema = new mongoose.Schema({
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    checkIn: { type: Date, required: true },
    checkOut: Date,
    status: { type: String, enum: ["present", "late", "half_day", "leave"], default: "present" },
    note: { type: String, trim: true, maxlength: 500 },
    editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

AttendanceSchema.index({ employee: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model("Attendance", AttendanceSchema);
