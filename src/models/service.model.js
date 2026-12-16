const mongoose = require('mongoose');

const CategorySchema  = new mongoose.Schema({
    categoryname: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 50
    },
    slug: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        unique: true
    },
    image: {
        type: String,
        trim: true
    },
    sortorder: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    isDeleted: {
        type: Boolean,
        default: false
    }
   
}, { timestamps: true})

const ServiceSchema = new mongoose.Schema({
    servicename: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
    },
    category: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required: true
    },
    slug: {
        type: String,
    },
    description: {
        type: String,
        trim: true
    },
    image: {
        type: String,
        trim: true
    },
    sortorder: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    staringPrice: {
        type: Number,
        default: 0
    },
    durationMinutes: { type: Number, min: 15, max: 1440, default: 60 },
    warrantyDays: {
        type: Number,
        min: 0,
        default: 0
    },
}, { timestamps: true });


module.exports = mongoose.model("Service", ServiceSchema);
