const mongoose = require("mongoose");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const employeeService = require("../services/employee.service");
const reviewService = require("../services/review.service");

const employmentStatuses = new Set(["active", "inactive", "on_leave", "suspended"]);
const employmentTypes = new Set(["full_time", "part_time", "contract"]);
const genders = new Set(["female", "male", "non_binary", "prefer_not_to_say"]);
const validId = (id) => mongoose.isObjectIdOrHexString(id);
const run = (res, fallback, action) => action().catch((error) => handleApiError(res, error, fallback));
const profileFields = ["jobTitle", "department", "employmentType", "dateOfJoining", "dateOfBirth", "gender", "address", "emergencyContact", "skills", "serviceAreas", "availability", "profilePhotoUrl", "certifications", "weeklyAvailability", "blockedDates", "internalNotes"];
const userFields = ["firstname", "lastname", "email", "phone"];

const validateAvailability = (availability) => {
    if (availability === undefined) return null;
    if (!Array.isArray(availability) || availability.length > 7) return "weeklyAvailability must be an array with at most 7 days";
    const seenDays = new Set();
    for (const shift of availability) {
        if (!Number.isInteger(shift?.dayOfWeek) || shift.dayOfWeek < 0 || shift.dayOfWeek > 6 || seenDays.has(shift.dayOfWeek)) return "Each weekly schedule day must be unique and between 0 (Sunday) and 6 (Saturday)";
        seenDays.add(shift.dayOfWeek);
        if (shift.isWorkingDay !== false) {
            const time = /^([01]\d|2[0-3]):[0-5]\d$/;
            if (!time.test(shift.startTime) || !time.test(shift.endTime) || shift.startTime >= shift.endTime) return "Working days require startTime and endTime in HH:mm format, with end after start";
        }
    }
    return null;
};

const createEmployee = (req, res) => {
    const body = req.body ?? {};
    const allowed = new Set(["firstname", "lastname", "email", "phone", "temporaryPassword", "employeeCode", ...profileFields]);
    const unknown = Object.keys(body).filter((key) => !allowed.has(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported employee fields", unknown);
    if (![body.firstname, body.email, body.phone, body.temporaryPassword].every((value) => typeof value === "string" && value.trim())) return sendApiError(res, 400, "First name, email, phone, and temporaryPassword are required");
    if (body.firstname.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) || body.phone.trim().length > 40) return sendApiError(res, 400, "Employee name, email, or phone is invalid");
    if (body.temporaryPassword.length < 8 || body.temporaryPassword.length > 72) return sendApiError(res, 400, "Temporary password must contain 8–72 characters");
    if (body.employmentType && !employmentTypes.has(body.employmentType)) return sendApiError(res, 400, "Invalid employmentType", [...employmentTypes]);
    if (body.gender && !genders.has(body.gender)) return sendApiError(res, 400, "Invalid gender", [...genders]);
    if (body.availability && !["available", "busy", "offline"].includes(body.availability)) return sendApiError(res, 400, "availability must be available, busy, or offline");
    if (body.skills !== undefined && (!Array.isArray(body.skills) || body.skills.some((id) => !validId(id)))) return sendApiError(res, 400, "skills must be an array of Service ids");
    if (body.serviceAreas !== undefined && (!Array.isArray(body.serviceAreas) || body.serviceAreas.some((area) => typeof area !== "string" || !area.trim() || area.length > 100))) return sendApiError(res, 400, "serviceAreas must be an array of non-empty strings up to 100 characters");
    const availabilityError = validateAvailability(body.weeklyAvailability);
    if (availabilityError) return sendApiError(res, 400, availabilityError);
    return run(res, "Failed to create employee", async () => sendApiResponse(res, 201, "Employee created successfully", await employeeService.createEmployee(body, req.user.id)));
};

const listEmployees = (req, res) => {
    const status = req.query.status;
    if (status && !employmentStatuses.has(status)) return sendApiError(res, 400, "Invalid employment status", [...employmentStatuses]);
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : undefined;
    const department = typeof req.query.department === "string" ? req.query.department.trim().slice(0, 100) : undefined;
    const area = typeof req.query.area === "string" ? req.query.area.trim().slice(0, 100) : undefined;
    if (req.query.area !== undefined && !area) return sendApiError(res, 400, "area must be a non-empty string");
    const availability = req.query.availability;
    if (availability && !["available", "busy", "offline"].includes(availability)) return sendApiError(res, 400, "Invalid availability", ["available", "busy", "offline"]);
    if (req.query.serviceId && !validId(req.query.serviceId)) return sendApiError(res, 400, "Invalid serviceId");
    return run(res, "Failed to retrieve employees", async () => sendApiResponse(res, 200, "Employees retrieved successfully", await employeeService.listEmployees({ status, availability, serviceId: req.query.serviceId, area, search, department })));
};

const listAvailableEmployees = (req, res) => {
    if (!validId(req.query.serviceId)) return sendApiError(res, 400, "A valid serviceId is required");
    const scheduleAt = new Date(req.query.scheduleAt);
    if (!req.query.scheduleAt || Number.isNaN(scheduleAt.getTime())) return sendApiError(res, 400, "A valid scheduleAt datetime is required");
    if (typeof req.query.address !== "string" || !req.query.address.trim()) return sendApiError(res, 400, "Booking address is required");
    return run(res, "Failed to retrieve available employees", async () => sendApiResponse(res, 200, "Available employees retrieved successfully", await employeeService.getAvailableEmployees({ serviceId: req.query.serviceId, scheduleAt, address: req.query.address.trim() })));
};

const getEmployee = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    return run(res, "Failed to retrieve employee", async () => sendApiResponse(res, 200, "Employee retrieved successfully", await employeeService.getEmployeeById(req.params.id)));
};

const updateEmployee = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    const body = req.body ?? {};
    const allowed = new Set([...userFields, ...profileFields]);
    const unknown = Object.keys(body).filter((key) => !allowed.has(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported employee fields", unknown);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one employee field is required");
    if (body.employmentType && !employmentTypes.has(body.employmentType)) return sendApiError(res, 400, "Invalid employmentType", [...employmentTypes]);
    if (body.gender && !genders.has(body.gender)) return sendApiError(res, 400, "Invalid gender", [...genders]);
    if (body.availability && !["available", "busy", "offline"].includes(body.availability)) return sendApiError(res, 400, "availability must be available, busy, or offline");
    if (body.skills !== undefined && (!Array.isArray(body.skills) || body.skills.some((id) => !validId(id)))) return sendApiError(res, 400, "skills must be an array of Service ids");
    if (body.serviceAreas !== undefined && (!Array.isArray(body.serviceAreas) || body.serviceAreas.some((area) => typeof area !== "string" || !area.trim() || area.length > 100))) return sendApiError(res, 400, "serviceAreas must be an array of non-empty strings up to 100 characters");
    const availabilityError = validateAvailability(body.weeklyAvailability);
    if (availabilityError) return sendApiError(res, 400, availabilityError);
    return run(res, "Failed to update employee", async () => sendApiResponse(res, 200, "Employee updated successfully", await employeeService.updateEmployee(req.params.id, body)));
};

const updateEmploymentStatus = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    const { status } = req.body ?? {};
    if (!employmentStatuses.has(status)) return sendApiError(res, 400, "Status must be active, inactive, on_leave, or suspended");
    if (Object.keys(req.body ?? {}).some((key) => key !== "status")) return sendApiError(res, 400, "Only status is supported");
    return run(res, "Failed to update employee status", async () => sendApiResponse(res, 200, "Employee status updated successfully", await employeeService.setEmploymentStatus(req.params.id, status, req.user.id)));
};

const resetEmployeePassword = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    const body = req.body ?? {};
    if (typeof body.temporaryPassword !== "string" || body.temporaryPassword.length < 8 || body.temporaryPassword.length > 72) return sendApiError(res, 400, "temporaryPassword must contain 8–72 characters");
    if (Object.keys(body).some((key) => key !== "temporaryPassword")) return sendApiError(res, 400, "Only temporaryPassword is supported");
    return run(res, "Failed to reset employee password", async () => {
        await employeeService.resetEmployeePassword(req.params.id, body.temporaryPassword);
        return sendApiResponse(res, 200, "Temporary password reset; employee must change it at next login", []);
    });
};

const getMyProfile = (req, res) => run(res, "Failed to retrieve employee profile", async () => sendApiResponse(res, 200, "Employee profile retrieved successfully", await employeeService.getEmployeeByUserId(req.user.id)));
const updateMyProfile = (req, res) => {
    const body = req.body ?? {};
    const allowed = new Set(["firstname", "lastname", "phone", "address", "emergencyContact"]);
    const unknown = Object.keys(body).filter((key) => !allowed.has(key));
    if (unknown.length) return sendApiError(res, 400, "Unsupported self-service profile fields", unknown);
    if (!Object.keys(body).length) return sendApiError(res, 400, "At least one profile field is required");
    return run(res, "Failed to update employee profile", async () => sendApiResponse(res, 200, "Employee profile updated successfully", await employeeService.updateOwnProfile(req.user.id, body)));
};
const getMyReviews = (req, res) => run(res, "Failed to retrieve employee reviews", async () => sendApiResponse(res, 200, "Approved employee reviews retrieved successfully", await reviewService.listEmployeeReviews(req.user.id)));
const getMyWorkHistory = (req, res) => run(res, "Failed to retrieve employee work history", async () => sendApiResponse(res, 200, "Employee work history retrieved successfully", await employeeService.getWorkHistory((await employeeService.getEmployeeForUser(req.user.id))._id)));

const getEmployeeWorkHistory = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    return run(res, "Failed to retrieve employee work history", async () => sendApiResponse(res, 200, "Employee work history retrieved successfully", await employeeService.getWorkHistory(req.params.id)));
};

const checkIn = (req, res) => {
    if (Object.keys(req.body ?? {}).length) return sendApiError(res, 400, "Check-in does not accept a payload");
    return run(res, "Failed to check in", async () => sendApiResponse(res, 201, "Attendance check-in recorded", await employeeService.checkIn(req.user.id)));
};

const checkOut = (req, res) => {
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => key !== "note")) return sendApiError(res, 400, "Only note is supported");
    if (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500)) return sendApiError(res, 400, "Attendance note must be 500 characters or fewer");
    return run(res, "Failed to check out", async () => sendApiResponse(res, 200, "Attendance check-out recorded", await employeeService.checkOut(req.user.id, body.note?.trim())));
};

const parseDateFilters = (req, res) => {
    const { from, to } = req.query;
    const isDateKey = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
    if ((from && !isDateKey(from)) || (to && !isDateKey(to))) {
        sendApiError(res, 400, "from and to must use YYYY-MM-DD format");
        return null;
    }
    if (from && to && from > to) {
        sendApiError(res, 400, "from must be on or before to");
        return null;
    }
    return { from, to };
};

const getMyAttendance = (req, res) => {
    const filters = parseDateFilters(req, res);
    if (!filters) return;
    return run(res, "Failed to retrieve attendance", async () => sendApiResponse(res, 200, "Attendance retrieved successfully", await employeeService.getAttendanceForUser(req.user.id, filters)));
};

const getEmployeeAttendance = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    const filters = parseDateFilters(req, res);
    if (!filters) return;
    return run(res, "Failed to retrieve employee attendance", async () => sendApiResponse(res, 200, "Employee attendance retrieved successfully", await employeeService.listAttendance(req.params.id, filters)));
};

const updateMyAvailability = (req, res) => {
    const body = req.body ?? {};
    if (Object.keys(body).length !== 1 || !["available", "offline"].includes(body.availability)) return sendApiError(res, 400, "availability must be available or offline");
    return run(res, "Failed to update availability", async () => sendApiResponse(res, 200, "Availability updated", await employeeService.setAvailability(req.user.id, body.availability)));
};

const getEmployeeRejects = (req, res) => {
    if (!validId(req.params.id)) return sendApiError(res, 400, "Invalid employee id");
    return run(res, "Failed to retrieve employee rejections", async () => sendApiResponse(res, 200, "Employee rejected assignments retrieved successfully", await employeeService.getEmployeeRejects(req.params.id)));
};

module.exports = { createEmployee, listEmployees, listAvailableEmployees, getEmployeeRejects, getEmployee, updateEmployee, updateEmploymentStatus, resetEmployeePassword, getMyProfile, updateMyProfile, getMyReviews, getMyWorkHistory, getEmployeeWorkHistory, checkIn, checkOut, getMyAttendance, getEmployeeAttendance, updateMyAvailability };
