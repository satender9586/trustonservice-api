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
    isDefault: {
        type: Boolean, default: false
    }

})


const BookingSchema = mongoose.Schema({
    booking: {
        type: String,
        unique:true
    },
    category :{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required:true
    },
    service : {
        type: mongoose.Schema.Types.ObjectId,
        ref:"Service",
        require: true
    },
    customer : {
        type: mongoose.Schema.Types.ObjectId,
        ref:"Customer",
        required: true
    },
    address:String,
    scheduleAt : Date,
    amount : {type: Number, default : 0},
    paidamount: {type: Number, default : 0},
    status: {
        type: string,
        enum: ["pending", "assigned", "accepted", "inprogress", "completed", "closed", "cancelled"],
        default:"pending"
    },
    servicename: String,
    warranty : Date,
    notes: String    
},{timestamps: true})

module.exports = mongoose.model("Booking", BookingSchema)