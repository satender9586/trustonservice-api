const express = require('express');
const app = express();
require('dotenv').config();
const connectDB = require('./src/config/DB.connection');
const cors = require('cors');
const authRoutes = require('./src/routes/auth.routes');

// Connect to MongoDB
// connectDB();


// Middleware for parsing JSON and enabling CORS
app.use(express.json());
app.use(cors());

// Routes
app.use('/api/v1/auth', authRoutes);



const PORT = process.env.PORT || 3000;

app.listen(PORT , ()=>{
    console.log(`Server is running on port ${PORT}`);
})
