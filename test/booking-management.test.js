const test = require("node:test");
const assert = require("node:assert/strict");
const Booking = require("../src/models/booking.model");
const Payment = require("../src/models/payment.model");
const { closeBooking, cancelBooking } = require("../src/services/booking-management.service");

const originals = { findById: Booking.findById, findOneAndUpdate: Booking.findOneAndUpdate, exists: Payment.exists, aggregate: Payment.aggregate };
const setBooking = (value) => { Booking.findById = () => ({ select: async () => value }); };
test.afterEach(() => { Object.assign(Booking, { findById: originals.findById, findOneAndUpdate: originals.findOneAndUpdate }); Object.assign(Payment, { exists: originals.exists, aggregate: originals.aggregate }); });

test("booking closure requires completion and finalized price", async () => {
    setBooking({ status: "inprogress", priceFinalized: false });
    await assert.rejects(closeBooking("booking-id", "admin-id", "Work completed and reviewed"), /Only completed bookings/);
    setBooking({ status: "completed", priceFinalized: false });
    await assert.rejects(closeBooking("booking-id", "admin-id", "Work completed and reviewed"), /Finalize the booking price/);
});

test("booking closure rejects unpaid or unreconciled balances", async () => {
    setBooking({ status: "completed", priceFinalized: true, amount: 100, paidamount: 50, paymentStatus: "partial" });
    Payment.aggregate = async () => [{ total: 50 }];
    await assert.rejects(closeBooking("booking-id", "admin-id", "Work completed and reviewed"), /full balance/);
    setBooking({ status: "completed", priceFinalized: true, amount: 100, paidamount: 100, paymentStatus: "paid" });
    Payment.aggregate = async () => [{ total: 80 }];
    await assert.rejects(closeBooking("booking-id", "admin-id", "Work completed and reviewed"), /full balance/);
});

test("booking closes with full reconciled payment and records reason", async () => {
    const id = "booking-id", actor = "admin-id", reason = "Customer handover and payment verified";
    setBooking({ _id: id, status: "completed", priceFinalized: true, amount: 100, paidamount: 100, paymentStatus: "paid" });
    Payment.aggregate = async () => [{ total: 100 }];
    let saved;
    Booking.findOneAndUpdate = async (filter, update) => { saved = { filter, update }; return { _id: id, status: "closed" }; };
    const result = await closeBooking(id, actor, reason);
    assert.equal(result.status, "closed");
    assert.equal(saved.update.$push.statusHistory.message, reason);
    assert.equal(String(saved.update.$push.statusHistory.changedBy), actor);
});

test("paid bookings cannot be cancelled and cancellation requires a reason", async () => {
    await assert.rejects(cancelBooking("booking-id", "admin-id", "bad"), /reason must contain/);
    setBooking({ status: "pending", assignedTo: null, assignments: [], paidamount: 0 });
    Payment.exists = async () => true;
    await assert.rejects(cancelBooking("booking-id", "admin-id", "Customer requested cancellation"), /recorded payment/);
});
