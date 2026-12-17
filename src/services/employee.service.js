const mongoose = require("mongoose");
const Employee = require("../models/employee.model");
const Attendance = require("../models/attendance.model");
const User = require("../models/user.model");
const Booking = require("../models/booking.model");
const Complaint = require("../models/complient.models");
const Review = require("../models/review.model");
const Service = require("../models/service.model");
const Payment = require("../models/payment.model");
const ApiError = require("../utils/ApiError");
const { hashPasswordGenerator } = require("../utils/HashPasswordGenerator");
const { populateJob } = require("./employee-booking.service");

const employeePopulate = (query) => query
    .populate("user", "firstname lastname email phone role isActive mustChangePassword")
    .populate("createdBy", "firstname lastname")
    .populate("employmentHistory.changedBy", "firstname lastname role");

const cleanList = (value, maxLength = 80) => [...new Set((Array.isArray(value) ? value : [])
    .filter((item) => typeof item === "string")
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean))];
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const assertServiceSkillsExist = async (skills) => {
    if (!Array.isArray(skills) || !skills.length) return;
    const ids = [...new Set(skills.map(String))];
    const found = await Service.countDocuments({ _id: { $in: ids } });
    if (found !== ids.length) throw new ApiError(400, "Every employee skill must reference an existing service");
};

const createEmployee = async (input, actorId) => {
    await assertServiceSkillsExist(input.skills);
    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedPhone = input.phone.trim();
    const existing = await User.findOne({ $or: [{ email: normalizedEmail }, { phone: normalizedPhone }] });
    if (existing) throw new ApiError(409, "A user with this email or phone already exists");

    const user = await User.create({
        firstname: input.firstname.trim(),
        lastname: typeof input.lastname === "string" ? input.lastname.trim() : undefined,
        email: normalizedEmail,
        phone: normalizedPhone,
        password: await hashPasswordGenerator(input.temporaryPassword),
        role: "employee",
        isActive: true,
        mustChangePassword: true,
    });
    try {
        const profile = await Employee.create({
            user: user._id,
            employeeCode: input.employeeCode?.trim().toUpperCase(),
            jobTitle: input.jobTitle?.trim(),
            department: input.department?.trim(),
            employmentType: input.employmentType,
            dateOfJoining: input.dateOfJoining,
            dateOfBirth: input.dateOfBirth,
            gender: input.gender,
            address: input.address?.trim(),
            emergencyContact: input.emergencyContact,
            skills: input.skills,
            serviceAreas: cleanList(input.serviceAreas, 100),
            availability: input.availability,
            profilePhotoUrl: input.profilePhotoUrl?.trim(),
            certifications: input.certifications,
            weeklyAvailability: input.weeklyAvailability,
            createdBy: actorId,
        });
        return employeePopulate(Employee.findById(profile._id));
    } catch (error) {
        await User.findByIdAndDelete(user._id).catch(() => {});
        throw error;
    }
};

const listEmployees = async ({ status, availability, serviceId, area, search, department } = {}) => {
    const filter = {};
    if (status) filter.employmentStatus = status;
    if (availability) filter.availability = availability;
    if (serviceId) filter.skills = serviceId;
    if (area) filter.serviceAreas = new RegExp(escapeRegex(area), "i");
    if (department) filter.department = department;
    let profiles = Employee.find(filter).populate("user", "firstname lastname email phone role isActive").sort({ createdAt: -1 });
    if (search) {
        const safeSearch = new RegExp(escapeRegex(search), "i");
        const users = await User.find({ role: "employee", $or: [
            { firstname: safeSearch },
            { lastname: safeSearch },
            { email: safeSearch },
            { phone: safeSearch },
        ] }).select("_id");
        filter.user = { $in: users.map((user) => user._id) };
        profiles = Employee.find(filter).populate("user", "firstname lastname email phone role isActive").sort({ createdAt: -1 });
    }
    const employees = await profiles;
    const userIds = employees.map((employee) => employee.user?._id).filter(Boolean);
    const [bookingStats, reviewStats] = await Promise.all([
        Booking.aggregate([
            { $match: { $or: [{ assignedTo: { $in: userIds } }, { "assignments.employee": { $in: userIds } }] } },
            { $unwind: "$assignments" },
            { $match: { "assignments.employee": { $in: userIds } } },
            { $group: { _id: { employee: "$assignments.employee", booking: "$_id" }, completed: { $max: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } } } },
            { $group: { _id: "$_id.employee", totalBookings: { $sum: 1 }, completedBookings: { $sum: "$completed" } } },
        ]),
        Review.aggregate([
            { $match: { employee: { $in: userIds }, status: "approved" } },
            { $group: { _id: "$employee", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } },
        ]),
    ]);
    const bookingByUser = new Map(bookingStats.map((stat) => [String(stat._id), stat]));
    const reviewByUser = new Map(reviewStats.map((stat) => [String(stat._id), stat]));
    return employees.map((employee) => ({
        ...employee.toObject(),
        metrics: {
            ...(bookingByUser.get(String(employee.user?._id)) ?? { totalBookings: 0, completedBookings: 0 }),
            ...(reviewByUser.get(String(employee.user?._id)) ?? { averageRating: null, reviewCount: 0 }),
        },
    }));
};

const getEmployeeById = async (employeeId) => {
    if (!mongoose.isObjectIdOrHexString(employeeId)) throw new ApiError(400, "Invalid employee id");
    const profile = await employeePopulate(Employee.findById(employeeId));
    if (!profile) throw new ApiError(404, "Employee not found");
    const userId = profile.user._id;
    const [bookingStats, reviewStats, attendanceCount] = await Promise.all([
        Booking.aggregate([
            { $match: { "assignments.employee": userId } },
            { $unwind: "$assignments" },
            { $match: { "assignments.employee": userId } },
            { $group: { _id: "$_id", completed: { $max: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } } } },
            { $group: { _id: null, totalBookings: { $sum: 1 }, completedBookings: { $sum: "$completed" } } },
        ]),
        Review.aggregate([{ $match: { employee: userId, status: "approved" } }, { $group: { _id: null, averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } }]),
        Attendance.countDocuments({ employee: profile._id }),
    ]);
    return {
        ...profile.toObject(),
        metrics: { ...(bookingStats[0] ?? { totalBookings: 0, completedBookings: 0 }), ...(reviewStats[0] ?? { averageRating: null, reviewCount: 0 }), attendanceDays: attendanceCount },
    };
};

const updateEmployee = async (employeeId, updates) => {
    const profile = await Employee.findById(employeeId);
    if (!profile) throw new ApiError(404, "Employee not found");
    if (updates.skills !== undefined) await assertServiceSkillsExist(updates.skills);
    const userUpdates = {};
    for (const field of ["firstname", "lastname", "email", "phone"]) {
        if (updates[field] !== undefined) userUpdates[field] = typeof updates[field] === "string" ? updates[field].trim() : updates[field];
    }
    if (userUpdates.email) userUpdates.email = userUpdates.email.toLowerCase();
    if (userUpdates.firstname !== undefined && (typeof userUpdates.firstname !== "string" || userUpdates.firstname.trim().length < 2)) throw new ApiError(400, "First name must contain at least 2 characters");
    if (userUpdates.lastname !== undefined && typeof userUpdates.lastname !== "string") throw new ApiError(400, "Last name must be text");
    if (userUpdates.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userUpdates.email)) throw new ApiError(400, "A valid email address is required");
    if (userUpdates.phone !== undefined && (typeof userUpdates.phone !== "string" || userUpdates.phone.trim().length < 7 || userUpdates.phone.trim().length > 40)) throw new ApiError(400, "Phone must contain 7–40 characters");
    if (Object.keys(userUpdates).length) {
        const duplicate = await User.findOne({ _id: { $ne: profile.user }, $or: [
            ...(userUpdates.email ? [{ email: userUpdates.email }] : []),
            ...(userUpdates.phone ? [{ phone: userUpdates.phone }] : []),
        ] });
        if (duplicate) throw new ApiError(409, "Email or phone is already used by another account");
        await User.findByIdAndUpdate(profile.user, { $set: userUpdates }, { runValidators: true });
    }
    const profileFields = ["jobTitle", "department", "employmentType", "dateOfJoining", "dateOfBirth", "gender", "address", "emergencyContact", "skills", "serviceAreas", "availability", "profilePhotoUrl", "certifications", "weeklyAvailability", "blockedDates", "internalNotes"];
    for (const field of profileFields) {
        if (updates[field] === undefined) continue;
        profile[field] = ["skills", "serviceAreas"].includes(field) ? cleanList(updates[field], field === "skills" ? 24 : 100) : updates[field];
    }
    await profile.save();
    return employeePopulate(Employee.findById(profile._id));
};

const setEmploymentStatus = async (employeeId, status, actorId) => {
    const profile = await Employee.findById(employeeId);
    if (!profile) throw new ApiError(404, "Employee not found");
    if (["inactive", "suspended"].includes(status)) {
        const [activeBooking, activeComplaint, openAttendance] = await Promise.all([
            Booking.exists({ assignedTo: profile.user, status: { $in: ["assigned", "accepted", "on_the_way", "inprogress"] } }),
            Complaint.exists({ assignedTo: profile.user, status: { $in: ["open", "in_progress", "escalated", "reopened"] } }),
            Attendance.exists({ employee: profile._id, checkOut: null }),
        ]);
        if (activeBooking || activeComplaint || openAttendance) throw new ApiError(409, "Close attendance and reassign or resolve this employee's active bookings and complaints before deactivation");
    }
    const previousStatus = profile.employmentStatus;
    if (previousStatus === status) return employeePopulate(Employee.findById(profile._id));
    const account = await User.findById(profile.user).select("isActive");
    if (!account) throw new ApiError(404, "Employee account not found");
    const previousActive = account.isActive !== false;
    const nextActive = !["inactive", "suspended"].includes(status);
    const userUpdate = await User.updateOne({ _id: profile.user }, { $set: { isActive: nextActive } });
    if ((userUpdate.matchedCount ?? userUpdate.n) !== 1) throw new ApiError(409, "Employee account could not be synchronized with the employment status");
    profile.employmentStatus = status;
    profile.employmentHistory.push({ status, message: `Employment status changed from ${previousStatus} to ${status}`, changedBy: actorId });
    try {
        await profile.save();
    } catch (error) {
        await User.updateOne({ _id: profile.user }, { $set: { isActive: previousActive } }).catch(() => {});
        throw error;
    }
    return employeePopulate(Employee.findById(profile._id));
};

const resetEmployeePassword = async (employeeId, temporaryPassword) => {
    const profile = await Employee.findById(employeeId);
    if (!profile) throw new ApiError(404, "Employee not found");
    const user = await User.findOneAndUpdate(
        { _id: profile.user, role: "employee" },
        { $set: { password: await hashPasswordGenerator(temporaryPassword), mustChangePassword: true } },
        { new: true, runValidators: true },
    );
    if (!user) throw new ApiError(404, "Employee account not found");
    return employeePopulate(Employee.findById(profile._id));
};

const getEmployeeForUser = async (userId) => {
    const profile = await employeePopulate(Employee.findOne({ user: userId }));
    if (!profile) throw new ApiError(404, "Employee profile not found");
    return profile;
};

const setAvailability = async (userId, availability) => {
    if (availability === "offline" && await Booking.exists({ assignedTo: userId, status: { $in: ["accepted", "on_the_way", "inprogress"] } })) {
        throw new ApiError(409, "Availability cannot be set offline while assigned work is active");
    }
    const profile = await Employee.findOneAndUpdate(
        { user: userId, employmentStatus: "active" },
        { $set: { availability } },
        { new: true, runValidators: true },
    );
    if (!profile) throw new ApiError(409, "Only active employees can update availability");
    return employeePopulate(Employee.findById(profile._id));
};

const getAvailableEmployees = async ({ serviceId, scheduleAt, address }) => {
    const service = await Service.findById(serviceId).select("durationMinutes");
    if (!service) throw new ApiError(404, "Service not found");
    const candidates = await Employee.find({ employmentStatus: "active", availability: "available" }).populate("user", "firstname lastname phone isActive");
    const eligible = await Promise.all(candidates.map(async (profile) => {
        if (!profile.user?.isActive) return null;
        try {
            await assertEmployeeAvailableForBooking({ userId: profile.user._id, scheduleAt, durationMinutes: service.durationMinutes ?? 60, serviceId, address });
            return profile;
        } catch (error) {
            if (error.statusCode === 409) return null;
            throw error;
        }
    }));
    return eligible.filter(Boolean);
};

const getEmployeeRejects = async (employeeId) => {
    const profile = await Employee.findById(employeeId).select("user");
    if (!profile) throw new ApiError(404, "Employee not found");
    return Booking.find({ "assignments.employee": profile.user, "assignments.response": "rejected" })
        .populate("customer", "firstName lastname phone")
        .populate("service", "servicename")
        .populate("assignments.employee", "firstname lastname")
        .sort({ updatedAt: -1 });
};

const getWorkHistory = async (employeeId) => {
    const profile = await Employee.findById(employeeId).populate("user", "firstname lastname");
    if (!profile) throw new ApiError(404, "Employee not found");
    const userId = profile.user._id;
    const [bookings, complaints, reviews, attendance] = await Promise.all([
        populateJob(Booking.find({ $or: [{ assignedTo: userId }, { "assignments.employee": userId }] }).sort({ scheduleAt: -1 })),
        Complaint.find({ $or: [{ assignedTo: userId }, { "assignments.employee": userId }] })
            .populate("booking", "booking status scheduleAt completedAt")
            .populate("customer", "firstName lastname phone")
            .sort({ updatedAt: -1 }),
        Review.find({ employee: userId }).populate("booking", "booking status scheduleAt").populate("customer", "firstName lastname").sort({ createdAt: -1 }),
        listAttendance(profile._id),
    ]);
    const payments = await Payment.find({ booking: { $in: bookings.map((booking) => booking._id) } }).populate("collectedBy", "firstname lastname").sort({ createdAt: -1 });
    const paymentsByBooking = new Map();
    for (const payment of payments) {
        const key = String(payment.booking);
        paymentsByBooking.set(key, [...(paymentsByBooking.get(key) ?? []), payment]);
    }
    for (const booking of bookings) booking.set("payments", paymentsByBooking.get(String(booking._id)) ?? [], { strict: false });
    return { employee: profile, bookings, complaints, reviews, attendance };
};

const getEmployeeByUserId = async (userId) => {
    const profile = await Employee.findOne({ user: userId });
    if (!profile) throw new ApiError(404, "Employee profile not found");
    return getEmployeeById(profile._id);
};

const updateOwnProfile = async (userId, updates) => {
    const profile = await Employee.findOne({ user: userId });
    if (!profile) throw new ApiError(404, "Employee profile not found");
    return updateEmployee(profile._id, updates);
};

const localParts = (date) => {
    const timeZone = require("../config/env").parseEnv().businessTimeZone;
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return { dateKey: `${values.year}-${values.month}-${values.day}`, dayOfWeek: weekdays[values.weekday], minutes: Number(values.hour) * 60 + Number(values.minute) };
};

const assertEmployeeAvailableForBooking = async ({ userId, bookingId, scheduleAt, durationMinutes = 60, serviceId, address = "" }) => {
    const profile = await Employee.findOne({ user: userId }).populate("user", "isActive");
    if (!profile || !profile.user?.isActive || profile.employmentStatus !== "active") throw new ApiError(409, "Employee is inactive or unavailable for assignment");
    if (["offline", "busy"].includes(profile.availability)) throw new ApiError(409, `Employee is marked ${profile.availability}`);
    if (profile.skills.length && !profile.skills.some((skill) => String(skill) === String(serviceId))) throw new ApiError(409, "Employee is not qualified for the selected service");
    if (profile.serviceAreas.length && !profile.serviceAreas.some((area) => String(address).toLowerCase().includes(area.toLowerCase()))) throw new ApiError(409, "Booking address is outside the employee's service areas");
    const local = localParts(scheduleAt);
    if (profile.blockedDates.some((blocked) => blocked.dateKey === local.dateKey)) throw new ApiError(409, "Employee is marked unavailable on this date");
    const shift = profile.weeklyAvailability.find((entry) => entry.dayOfWeek === local.dayOfWeek);
    const start = shift?.startTime ? Number(shift.startTime.slice(0, 2)) * 60 + Number(shift.startTime.slice(3)) : null;
    const end = shift?.endTime ? Number(shift.endTime.slice(0, 2)) * 60 + Number(shift.endTime.slice(3)) : null;
    if (!shift?.isWorkingDay || start === null || end === null || local.minutes < start || local.minutes + durationMinutes > end) {
        throw new ApiError(409, "Booking time is outside the employee's working availability");
    }
    const [lower, upper] = [new Date(scheduleAt.getTime() - 24 * 60 * 60 * 1000), new Date(scheduleAt.getTime() + 24 * 60 * 60 * 1000)];
    const otherBookings = await Booking.find({
        assignedTo: userId,
        _id: { $ne: bookingId },
        status: { $in: ["assigned", "accepted", "on_the_way", "inprogress"] },
        scheduleAt: { $gte: lower, $lte: upper },
    }).populate("service", "durationMinutes").select("scheduleAt service");
    const requestedEnd = scheduleAt.getTime() + durationMinutes * 60000;
    const conflict = otherBookings.some((booking) => {
        const existingStart = booking.scheduleAt.getTime();
        const existingEnd = existingStart + (booking.service?.durationMinutes ?? 60) * 60000;
        return scheduleAt.getTime() < existingEnd && existingStart < requestedEnd;
    });
    if (conflict) throw new ApiError(409, "Employee already has a booking during this time");
    return profile;
};

const currentDateKey = () => localParts(new Date()).dateKey;
const checkIn = async (userId) => {
    const profile = await Employee.findOne({ user: userId, employmentStatus: "active" });
    if (!profile) throw new ApiError(409, "Only active employees can check in");
    try {
        const now = new Date();
        const local = localParts(now);
        const shift = profile.weeklyAvailability.find((entry) => entry.dayOfWeek === local.dayOfWeek);
        const start = shift?.startTime ? Number(shift.startTime.slice(0, 2)) * 60 + Number(shift.startTime.slice(3)) : null;
        const attendanceStatus = shift?.isWorkingDay && start !== null && local.minutes > start + 10 ? "late" : "present";
        return await Attendance.create({ employee: profile._id, dateKey: local.dateKey, checkIn: now, status: attendanceStatus });
    } catch (error) {
        if (error?.code === 11000) throw new ApiError(409, "You have already checked in today");
        throw error;
    }
};

const checkOut = async (userId, note) => {
    const profile = await Employee.findOne({ user: userId });
    if (!profile) throw new ApiError(404, "Employee profile not found");
    const attendance = await Attendance.findOneAndUpdate(
        { employee: profile._id, checkOut: null },
        { $set: { checkOut: new Date(), ...(note ? { note } : {}) } },
        { new: true, runValidators: true },
    );
    if (!attendance) throw new ApiError(409, "No open check-in was found for today");
    return attendance;
};

const listAttendance = async (employeeId, { from, to } = {}) => {
    const filter = { employee: employeeId };
    if (from || to) filter.dateKey = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    return Attendance.find(filter).populate("employee", "employeeCode").sort({ dateKey: -1 });
};

const getAttendanceForUser = async (userId, filters) => {
    const profile = await Employee.findOne({ user: userId });
    if (!profile) throw new ApiError(404, "Employee profile not found");
    return listAttendance(profile._id, filters);
};

module.exports = {
    createEmployee,
    listEmployees,
    getEmployeeById,
    updateEmployee,
    setEmploymentStatus,
    resetEmployeePassword,
    getEmployeeForUser,
    getEmployeeByUserId,
    updateOwnProfile,
    getWorkHistory,
    assertEmployeeAvailableForBooking,
    checkIn,
    checkOut,
    setAvailability,
    getAvailableEmployees,
    getEmployeeRejects,
    listAttendance,
    getAttendanceForUser,
};
