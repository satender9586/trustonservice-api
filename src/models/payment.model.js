const mongoose = require("mongoose");

const PaymentSchema = new mongoose.Schema({
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    amount: { type: Number, required: true, min: 0.01, max: 100000000 },
    method: { type: String, enum: ["cash", "upi"], required: true },
    reference: { type: String, trim: true, maxlength: 120 },
    note: { type: String, trim: true, maxlength: 500 },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

PaymentSchema.index({ booking: 1, createdAt: -1 });
module.exports = mongoose.model("Payment", PaymentSchema);
