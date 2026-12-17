const mongoose = require("mongoose");
const { validateEnv } = require("./env");

const connectDB = async () => {
  const { mongoUri } = validateEnv();
  const connection = await mongoose.connect(mongoUri, {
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
