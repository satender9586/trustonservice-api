const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const app = require("../app");
const User = require("../src/models/user.model");

let server;
let baseUrl;
const originalFindById = User.findById;
test.before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    User.findById = (id) => {
        const user = { _id: id, role: User.__testRole || "customer", email: "test@example.com", isActive: true, mustChangePassword: false };
        return { select: async () => user, then: (resolve, reject) => Promise.resolve(user).then(resolve, reject) };
    };
});
test.after(async () => {
    User.findById = originalFindById;
    if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

const authHeaders = (role) => {
    User.__testRole = role;
    const token = jwt.sign({ id: new mongoose.Types.ObjectId().toString(), role }, process.env.JWT_SECRET);
    return { authorization: `Bearer ${token}` };
};

test("staff and customer roles cannot cross admin and employee route groups", async () => {
    const cases = [
        ["/api/v1/bookings", "employee"],
        ["/api/v1/bookings", "customer"],
        ["/api/v1/customers", "employee"],
        ["/api/v1/reports/overview", "employee"],
        ["/api/v1/audit-events", "manager"],
        ["/api/v1/employee/jobs", "manager"],
        ["/api/v1/employee/jobs", "customer"],
        ["/api/v1/employees/me", "manager"],
    ];
    for (const [route, role] of cases) {
        const response = await fetch(`${baseUrl}${route}`, { headers: authHeaders(role) });
        assert.equal(response.status, 403, `${role} must not access ${route}`);
    }
});


test("refresh endpoint accepts a valid refresh cookie without an access token", async () => {
    const refreshToken = jwt.sign({ id: new mongoose.Types.ObjectId().toString(), role: "customer" }, process.env.JWT_REFRESH_SECRET);
    const response = await fetch(`${baseUrl}/api/v1/auth/refresh-token`, { method: "POST", headers: { cookie: `refreshToken=${refreshToken}` } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie") || "", /accessToken=/);
});
