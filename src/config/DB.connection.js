const mongoose = require("mongoose");
require('dotenv').config();

const connectDB = async () => {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  const connection = await mongoose.connect(process.env.MONGO_URI, {
    maxPoolSize: 10,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxIdleTimeMS: 30000,
  });
  console.log(`MongoDB connected: ${connection.connection.host}`);
  return connection;
}


module.exports = connectDB;
