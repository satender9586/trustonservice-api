require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const { sendApiError, handleApiError } = require("./src/utils/responseHandler");
const connectDB = require("./src/config/DB.connection");
const authRoutes = require("./src/routes/auth.routes");
const leadRoutes = require("./src/routes/lead.routes");
const bookingRoutes = require("./src/routes/booking.routes");
const employeeRoutes = require("./src/routes/employee.routes");
const complaintRoutes = require("./src/routes/complient.routes");
const employeeManagementRoutes = require("./src/routes/employee-management.routes");
const reviewRoutes = require("./src/routes/review.routes");
const catalogRoutes = require("./src/routes/catalog.routes");
const customerRoutes = require("./src/routes/customer.routes");
const uploadRoutes = require("./src/routes/upload.routes");
const reportRoutes = require("./src/routes/report.routes");
const auditRoutes = require("./src/routes/audit.routes");
const authMiddleware = require("./src/middlewares/auth.middleware");
const authorizeRoles = require("./src/middlewares/authorizeRoles.middleware");
const { uploadDir } = require("./src/controllers/upload.controller");

const app = express();
let databaseConnection;

const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
if (!isProduction && !allowedOrigins.length) {
    allowedOrigins.push("http://localhost:5173", "http://127.0.0.1:5173");
}

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY_HOPS ? Number(process.env.TRUST_PROXY_HOPS) : false);
app.use(helmet());

// Connect before opening the listener so health and API traffic reflect DB availability.
const startDatabase = () => {
    if (!databaseConnection) databaseConnection = connectDB();
    return databaseConnection;
};

app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
}));
app.use(express.json({ limit: "1mb", strict: true }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(cookieParser());

const createRateLimiter = (limit, message) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => sendApiError(res, 429, message),
});
const authRateLimit = createRateLimiter(20, "Too many authentication requests. Try again later.");
const publicLeadRateLimit = createRateLimiter(30, "Too many lead submissions. Try again later.");
const publicComplaintRateLimit = createRateLimiter(10, "Too many complaint submissions. Try again later.");
const publicReviewRateLimit = createRateLimiter(10, "Too many review submissions. Try again later.");

app.get("/health", (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    return res.status(connected ? 200 : 503).json({ status: connected ? "ok" : "unavailable", database: connected ? "connected" : "disconnected" });
});

// Routes
app.use("/api/v1/auth", authRateLimit, authRoutes);
app.use("/api/v1/uploads", uploadRoutes);
app.use("/uploads", authMiddleware, authorizeRoles("admin", "manager", "employee"), express.static(uploadDir, { dotfiles: "deny", index: false, fallthrough: false, maxAge: "1d", setHeaders(res, filePath) { res.setHeader("X-Content-Type-Options", "nosniff"); if (filePath.endsWith(".pdf")) res.setHeader("Content-Disposition", "attachment"); } }));
app.use("/api/v1/reports", reportRoutes);
app.use("/api/v1/audit-events", auditRoutes);
app.post("/api/v1/leads/create-lead", publicLeadRateLimit);
app.use("/api/v1/leads", leadRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/employee", employeeRoutes);
app.use("/api/v1/employees", employeeManagementRoutes);
app.post("/api/v1/reviews/intake", publicReviewRateLimit);
app.patch("/api/v1/reviews/intake", publicReviewRateLimit);
app.post("/api/v1/reviews/intake/status", publicReviewRateLimit);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/categories", catalogRoutes.categories);
app.use("/api/v1/services", catalogRoutes.services);
app.use("/api/v1/customers", customerRoutes);
app.post("/api/v1/complaints/intake", publicComplaintRateLimit);
app.use("/api/v1/complaints", complaintRoutes);

app.use((_req, res) => sendApiError(res, 404, "Route not found"));
app.use((error, _req, res, _next) => {
    if (error.message === "Origin is not allowed by CORS") return sendApiError(res, 403, "Origin is not allowed by CORS");
    if ((error.statusCode || error.status || 500) >= 500) console.error("Request failed:", error);
    return handleApiError(res, error, "Internal server error");
});

const startServer = async () => {
    const requiredEnv = ["MONGO_URI", "JWT_SECRET", "JWT_REFRESH_SECRET"];
    const missingEnv = requiredEnv.filter((name) => !process.env[name]);
    if (missingEnv.length) throw new Error(`Missing required environment variables: ${missingEnv.join(", ")}`);
    if (isProduction && !allowedOrigins.length) throw new Error("Set ALLOWED_ORIGINS to trusted frontend origins in production");
    if (isProduction && requiredEnv.slice(1).some((name) => process.env[name].length < 32)) {
        throw new Error("JWT_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters in production");
    }
    if (process.env.TRUST_PROXY_HOPS && !Number.isInteger(Number(process.env.TRUST_PROXY_HOPS))) {
        throw new Error("TRUST_PROXY_HOPS must be an integer");
    }

    const port = Number(process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port");
    await startDatabase();

    const server = app.listen(port, "0.0.0.0", () => console.log(`API listening on port ${port}`));
    server.requestTimeout = 120_000;
    server.headersTimeout = 65_000;
    server.keepAliveTimeout = 5_000;
    server.on("error", async (error) => {
        console.error("HTTP server error:", error);
        await mongoose.disconnect();
        process.exitCode = 1;
    });

    let shuttingDown = false;
    const shutdown = (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`${signal} received; shutting down`);
        const forceExit = setTimeout(() => process.exit(1), 10_000);
        forceExit.unref();
        server.close(async (error) => {
            try {
                await mongoose.disconnect();
                if (error) throw error;
                clearTimeout(forceExit);
            } catch (shutdownError) {
                console.error("Server shutdown failed:", shutdownError);
                process.exitCode = 1;
            }
        });
    };
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
    return server;
};

if (require.main === module) {
    startServer().catch((error) => {
        console.error("API startup failed:", error.message);
        process.exitCode = 1;
    });
}

module.exports = app;
module.exports.startServer = startServer;
