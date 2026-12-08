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
    description: {
        type: String,
        trim: true
    },
    category: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required: true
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
    },
    staringPrice: {
        type: Number,
        default: 0
    },
    basePrice: {
        type: Number,
        default: 0
    },
    duration: {
        type: Number,
        default: 0
    },
    inclusions: {
        type: [String],
        default: []
    },
    exclusions: {
        type: [String],
        default: []
    },
    termsAndConditions: {
        type: String,
        trim: true
    }
}, { timestamps: true });



const Category = mongoose.model("Category", CategorySchema);
const Service = mongoose.model("Service", ServiceSchema);

module.exports = { Category, Service };