const mongoose = require("mongoose");
require('dotenv').config();

const connectDB = async () => {
  try {
    const connection = await mongoose.connect(
      process.env.MONGO_URI,
      // {
      //   maxPoolSize: 10,
      //   minPoolSize: 2,
      //   serverSelectionTimeoutMS: 5000,
      //   socketTimeoutMS: 45000,
      //   maxIdleTimeMS: 30000,
      //  }
    );
    console.log(`MongoDB connected : ${connection.connection.host}`);
  } catch (error) {
    console.error("Error connecting to MongoDB:", error);
  }
}


module.exports = connectDB;