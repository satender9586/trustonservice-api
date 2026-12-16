const mongoose = require("mongoose");

const CategorySchema = new mongoose.Schema({
    categoryname: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 80 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 100, unique: true },
    description: { type: String, trim: true, maxlength: 1000 },
    image: { type: String, trim: true, maxlength: 2000 },
    sortorder: { type: Number, default: 0, min: 0, max: 100000 },
    isActive: { type: Boolean, default: true, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

CategorySchema.pre("validate", function normalizeCategory() {
    if (this.categoryname) this.categoryname = this.categoryname.trim().toLowerCase();
    if (this.slug) this.slug = this.slug.trim().toLowerCase();
    if (!this.slug && this.categoryname) this.slug = this.categoryname.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
});

CategorySchema.index({ isDeleted: 1, isActive: 1, sortorder: 1, categoryname: 1 });

module.exports = mongoose.models.Category || mongoose.model("Category", CategorySchema);
