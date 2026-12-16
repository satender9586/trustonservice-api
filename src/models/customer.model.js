const mongoose = require("mongoose")

const AddressSchema = mongoose.Schema({
    label: {
        type:String,
        enum:["office", "home"]
    },
    line: {
        type : String,
        required: true
    },
    area: {
        type:String,
        required: true
    },
    city: {
        type : String
    },
    pincode: String,
    address: String,
    isDefault: {
        type: Boolean, default: false
    }

})

const EmployeeFeedbackSchema = new mongoose.Schema({
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    message: { type: String, required: true, trim: true, minlength: 2, maxlength: 1000 },
    submittedAt: { type: Date, default: Date.now },
});

const CustomerSchema = mongoose.Schema({
    firstName : {
        type: String,
        required: true,
        trim:true,
        maxlength:40
    },
    lastname : {
        type: String,
        trim:true,
        maxlength:40
    },
    phone : {
        type: String,
        required: true,
        trim:true,
        maxlength:40
    },
    email: {
        type: String,
        required: true,
        trim:true,
        maxlength:254,
        lowercase:true
    },
    address:[AddressSchema],
    lead: {
        type : mongoose.Schema.Types.ObjectId,
        ref:"Lead"
    },
    allbookings: [
        {
            type:mongoose.Schema.Types.ObjectId,
            ref:"Booking",
        }
    ],
    complaints: [{ type: mongoose.Schema.Types.ObjectId, ref: "Complaint" }],
    reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: "Review" }],
    employeeFeedback: { type: [EmployeeFeedbackSchema], default: [] },
   

},{timestamps:true})

module.exports = mongoose.model("Customer", CustomerSchema)
