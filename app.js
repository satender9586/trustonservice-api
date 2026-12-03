const express = require('express');
const app = express();
require('dotenv').config();
const connectDB = require('./src/config/DB.connection');
const cors = require('cors');

// Connect to MongoDB
connectDB();


// Middleware for parsing JSON and enabling CORS
app.use(express.json());
app.use(cors());



const PORT = process.env.PORT || 3000;

app.listen(PORT , ()=>{
    console.log(`Server is running on port ${PORT}`);
})
