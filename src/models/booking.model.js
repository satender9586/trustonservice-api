const mongoose = require("mongoose");

const AssignmentSchema = new mongoose.Schema({
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, enum: ["assigned", "reassigned"], required: true },
    note: { type: String, trim: true, maxlength: 500 },
    assignedAt: { type: Date, default: Date.now },
}, { _id: true });

const BookingSchema = mongoose.Schema({
    booking: {
        type: String,
        unique: true,
    },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", unique: true, sparse: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignments: { type: [AssignmentSchema], default: [] },
    category :{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required:true
    },
    service : {
        type: mongoose.Schema.Types.ObjectId,
        ref:"Service",
        required: true
    },
    customer : {
        type: mongoose.Schema.Types.ObjectId,
        ref:"Customer",
        required: true
    },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    scheduleAt : { type: Date, required: true },
    amount: { type: Number, min: 0, default: 0 },
    paidamount: { type: Number, min: 0, default: 0 },
    status: {
        type: String,
        enum: ["pending", "confirmed", "assigned", "accepted", "inprogress", "completed", "closed", "cancelled"],
        default:"pending",
    },
    servicename: { type: String, trim: true },
    warranty : Date,
    notes: { type: String, trim: true, maxlength: 2000 }
}, { timestamps: true });

BookingSchema.pre("validate", function setBookingNumber() {
    if (!this.booking) this.booking = `BK-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    if (this.paidamount > this.amount) this.invalidate("paidamount", "Paid amount cannot exceed the booking amount");
});

BookingSchema.index({ status: 1, scheduleAt: 1 });

module.exports = mongoose.model("Booking", BookingSchema);
