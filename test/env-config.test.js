const test = require("node:test");
const assert = require("node:assert/strict");
const { parseEnv, validateEnv } = require("../src/config/env");
const config = {
    NODE_ENV: "test",
    PORT: "3001",
    MONGO_URI: "mongodb://127.0.0.1:27017/trustonservice_test",
    JWT_SECRET: "x".repeat(48),
    JWT_REFRESH_SECRET: "y".repeat(48),
    ALLOWED_ORIGINS: "http://localhost:5173",
};
test("environment parser provides validated defaults", () => {
    const result = validateEnv(config);
    assert.equal(result.port, 3001);
    assert.equal(result.maxUploadBytes, 10 * 1024 * 1024);
    assert.equal(result.businessTimeZone, "Asia/Kolkata");
});
test("environment validator rejects missing/weak/equal secrets", () => {
    assert.throws(() => validateEnv({ ...config, MONGO_URI: "" }), /MONGO_URI/);
    assert.throws(() => validateEnv({ ...config, JWT_SECRET: "weak" }), /at least 32 characters/);
    assert.throws(() => validateEnv({ ...config, JWT_REFRESH_SECRET: config.JWT_SECRET }), /different/);
});
test("environment parser validates ports, timezone, and exact origins", () => {
    assert.throws(() => parseEnv({ ...config, PORT: "99999" }), /PORT/);
    assert.throws(() => parseEnv({ ...config, BUSINESS_TIMEZONE: "Mars/Olympus" }), /BUSINESS_TIMEZONE/);
    assert.throws(() => parseEnv({ ...config, ALLOWED_ORIGINS: "https://example.com/path" }), /exact HTTP\(S\) origins/);
});
test("production requires a trusted frontend origin", () => {
    assert.throws(() => validateEnv({ ...config, NODE_ENV: "production", ALLOWED_ORIGINS: "" }), /ALLOWED_ORIGINS is required/);
});
