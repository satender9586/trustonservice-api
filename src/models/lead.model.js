const mongoose = require("mongoose");

const LeadSchema = new mongoose.Schema({
    firstname: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
    },
    lastname: {
        type: String,
        trim: true,
        lowercase: true
    },
    email : {
        type: String,
        required: true,
        unique: true,
        trime: true,
        tolowercase: true
    },
    phone: {
        type: String,
        required: true,
        trime: true
    },
    status: {
        type: String,
        enum: ["new", "contacted", "qualified", "lost"],
        default: "new"
    },
    category: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required: true
    },
    services: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service",
        required: true
    },
    statushistory:[
        {
            status:String,
            message:{type: String, required:true},
            changedby: {type:mongoose.Schema.Types.ObjectId},
            date:{type:Date, default: Date.now}
        }
    ],
    description: {
        type: String,
        trim: true
    }
}, { timestamps: true });

module.exports = mongoose.model("Lead", LeadSchema);