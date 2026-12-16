const express = require('express');
const app = express();
require('dotenv').config();
const connectDB = require('./src/config/DB.connection');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const authRoutes = require('./src/routes/auth.routes');
const leadRoutes = require('./src/routes/lead.routes');
const bookingRoutes = require("./src/routes/booking.routes")

// Connect to MongoDB
connectDB();


// Middleware for parsing JSON and enabling CORS
app.use(express.json());
app.use(cors());
app.use(cookieParser());

// Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/leads', leadRoutes);
app.use('/api/v1/booking', bookingRoutes);





const PORT = process.env.PORT || 3000;

app.listen(PORT , ()=>{
    console.log(`Server is running on port ${PORT}`);
})
