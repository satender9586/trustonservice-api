const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../app");

let server;
let baseUrl;
test.before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
    if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("protected booking and report endpoints reject anonymous HTTP requests", async () => {
    for (const route of ["/api/v1/auth/me", "/api/v1/bookings", "/api/v1/reports/overview", "/api/v1/audit-events"]) {
        const response = await fetch(`${baseUrl}${route}`);
        assert.equal(response.status, 401, `${route} should require authentication`);
    }
});

test("public lead intake validates payload before database access", async () => {
    const response = await fetch(`${baseUrl}/api/v1/leads/create-lead`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
    });
    assert.equal(response.status, 400);
});

test("unknown API routes return the shared not-found response", async () => {
    const response = await fetch(`${baseUrl}/api/v1/route-that-does-not-exist`);
    assert.equal(response.status, 404);
});
