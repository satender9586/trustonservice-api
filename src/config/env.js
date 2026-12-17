const path = require("node:path");
require("dotenv").config();

const integer = (name, value, fallback, min, max) => {
    if (value === undefined || value === "") return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`${name} must be an integer from ${min} to ${max}`);
    return parsed;
};

const parseEnv = (source = process.env) => {
    const nodeEnv = source.NODE_ENV || "development";
    if (!["development", "test", "production"].includes(nodeEnv)) throw new Error("NODE_ENV must be development, test, or production");
    const allowedOrigins = (source.ALLOWED_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean);
    for (const origin of allowedOrigins) {
        let parsed;
        try { parsed = new URL(origin); } catch { throw new Error(`Invalid ALLOWED_ORIGINS origin: ${origin}`); }
        if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) throw new Error(`ALLOWED_ORIGINS must contain exact HTTP(S) origins: ${origin}`);
    }
    if (nodeEnv !== "production" && !allowedOrigins.length) allowedOrigins.push("http://localhost:5173", "http://127.0.0.1:5173");
    const timeZone = source.BUSINESS_TIMEZONE || "Asia/Kolkata";
    try { new Intl.DateTimeFormat("en-US", { timeZone }); } catch { throw new Error("BUSINESS_TIMEZONE must be a valid IANA timezone"); }
    const mongoUri = (source.MONGO_URI || "").trim();
    if (mongoUri) {
        let parsed;
        try { parsed = new URL(mongoUri); } catch { throw new Error("MONGO_URI must be a valid mongodb:// or mongodb+srv:// URL"); }
        if (!["mongodb:", "mongodb+srv:"].includes(parsed.protocol) || !parsed.hostname) throw new Error("MONGO_URI must use mongodb:// or mongodb+srv:// and include a host");
    }
    return Object.freeze({
        nodeEnv, isProduction: nodeEnv === "production",
        port: integer("PORT", source.PORT, 3000, 1, 65535), mongoUri,
        jwtSecret: source.JWT_SECRET || "", jwtRefreshSecret: source.JWT_REFRESH_SECRET || "",
        allowedOrigins, trustProxyHops: integer("TRUST_PROXY_HOPS", source.TRUST_PROXY_HOPS, 0, 0, 10),
        businessTimeZone: timeZone,
        uploadDir: path.resolve(source.UPLOAD_DIR || path.join(process.cwd(), "uploads")),
        maxUploadBytes: integer("MAX_UPLOAD_BYTES", source.MAX_UPLOAD_BYTES, 10 * 1024 * 1024, 1, 100 * 1024 * 1024),
    });
};

const validateEnv = (source = process.env) => {
    const config = parseEnv(source);
    const missing = ["MONGO_URI", "JWT_SECRET", "JWT_REFRESH_SECRET"].filter((key) => !String(source[key] || "").trim());
    if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
    if (config.jwtSecret.length < 32 || config.jwtRefreshSecret.length < 32) throw new Error("JWT_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters");
    if (config.jwtSecret === config.jwtRefreshSecret) throw new Error("JWT_SECRET and JWT_REFRESH_SECRET must be different");
    if (/^replace[-_]/i.test(config.jwtSecret) || /^replace[-_]/i.test(config.jwtRefreshSecret)) throw new Error("Replace the example JWT secrets with generated values");
    if (config.isProduction && !config.allowedOrigins.length) throw new Error("ALLOWED_ORIGINS is required in production");
    return config;
};

module.exports = { parseEnv, validateEnv };
