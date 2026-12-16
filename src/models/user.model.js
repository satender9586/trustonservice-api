
const mongoose = require("mongoose");


const UserSchema = new mongoose.Schema(
  {
    firstname: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },

    lastname: {
      type: String,
      lowercase: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 4,
      maxlength: 254,
    },
    password : {
      type: String,
      required: true,
      trim: true,
      minlength: 4,
      maxlength: 255,
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    role: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      enum: {
        values: ["admin", "manager" , "customer", "employee"],
        message: "{VALUE} is not a valid role",
      },
      default: "customer",
    },
    isActive: { type: Boolean, default: true, index: true },
    mustChangePassword: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model("User", UserSchema);
