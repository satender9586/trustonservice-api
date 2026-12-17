const Booking = require("../models/booking.model");
const Lead = require("../models/lead.model");
const Customer = require("../models/customer.model");
const Complaint = require("../models/complient.models");
const Employee = require("../models/employee.model");

const getOverview = async ({ from, to }) => {
  const date = {};
  if (from) date.$gte = from;
  if (to) date.$lte = to;
  const bookingFilter = Object.keys(date).length ? { createdAt: date } : {};
  const [bookingStatus, leadsByStatus, complaintsByStatus, customers, employees, revenue] = await Promise.all([
    Booking.aggregate([{ $match: bookingFilter }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Lead.aggregate([{ $match: Object.keys(date).length ? { createdAt: date } : {} }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Complaint.aggregate([{ $match: Object.keys(date).length ? { createdAt: date } : {} }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Customer.countDocuments({ isDeleted: { $ne: true }, isActive: true }),
    Employee.countDocuments({ employmentStatus: "active" }),
    Booking.aggregate([{ $match: { ...bookingFilter, status: { $in: ["completed", "closed"] } } }, { $group: { _id: null, bookedAmount: { $sum: "$amount" }, collectedAmount: { $sum: "$paidamount" } } }]),
  ]);
  return { bookingsByStatus: bookingStatus, leadsByStatus, complaintsByStatus, activeCustomers: customers, activeEmployees: employees, revenue: revenue[0] || { bookedAmount: 0, collectedAmount: 0 } };
};
module.exports = { getOverview };
