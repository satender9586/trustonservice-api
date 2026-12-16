const mongoose = require("mongoose");

const ServiceSchema = new mongoose.Schema({
    servicename: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 120 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 140, unique: true },
    description: { type: String, trim: true, maxlength: 3000 },
    image: { type: String, trim: true, maxlength: 2000 },
    sortorder: { type: Number, default: 0, min: 0, max: 100000 },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    staringPrice: { type: Number, default: 0, min: 0, max: 100000000 },
    durationMinutes: { type: Number, min: 15, max: 1440, default: 60 },
    warrantyDays: { type: Number, min: 0, max: 3650, default: 0 },
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

ServiceSchema.virtual("startingPrice").get(function getStartingPrice() {
    return this.staringPrice;
}).set(function setStartingPrice(value) {
    this.staringPrice = value;
});

ServiceSchema.pre("validate", function normalizeService() {
    if (this.servicename) this.servicename = this.servicename.trim().toLowerCase();
    if (this.slug) this.slug = this.slug.trim().toLowerCase();
    if (!this.slug && this.servicename) this.slug = this.servicename.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
});

ServiceSchema.index({ category: 1, isDeleted: 1, isActive: 1, sortorder: 1, servicename: 1 });

module.exports = mongoose.models.Service || mongoose.model("Service", ServiceSchema);
