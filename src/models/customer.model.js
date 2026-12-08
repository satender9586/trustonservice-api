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

const CustomerSchema = mongoose.Schema({
    firstName : {
        type: String,
        require: true,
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
        require: true,
        trim:true,
        maxlength:40
    },
    email: {
        type: String,
        required: true,
        trim:true
    },
    address:[AddressSchema],
    lead: {
        type : mongoose.Schema.Types.ObjectId,
        ref:"Leads"
    },
    bookings:{
        type: String,
    }



},{timestamps:true})

module.exports = mongoose.model("Customer", CustomerSchema)