const mongoose = require("mongoose");
const Booking = require("../models/booking.model");
const Lead = require("../models/lead.model");
const Customer = require("../models/customer.model");
const customerService = require("../services/customer.service");
const Category = require("../models/category.model");
const Service = require("../models/service.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");
const { handleApiError: sendError, sendApiResponse } = require("../utils/responseHandler");
const { addAdditionalItem, finalizeBookingPrice } = require("../services/booking-pricing.service");
const { confirmBooking: confirmBookingWorkflow, cancelBooking: cancelBookingWorkflow, closeBooking: closeBookingWorkflow } = require("../services/booking-management.service");
const { assertEmployeeAvailableForBooking } = require("../services/employee.service");
const { recordEmployeeStat, refreshEmployeeAvailability } = require("../services/employee-stats.service");

const bookingStatuses = new Set(["pending", "confirmed", "assigned", "accepted", "on_the_way", "inprogress", "completed", "cancelled", "closed"]);
const bookingAddressFields = ["label", "name", "phone", "line", "line2", "area", "city", "state", "pincode", "country", "landmark", "instructions"];
const validateBookingAddress = (address) => {
    if (!address || typeof address !== "object" || Array.isArray(address)) return "address must be a complete address object";
    const unknown = Object.keys(address).filter((field) => !bookingAddressFields.includes(field));
    if (unknown.length) return `Unsupported address fields: ${unknown.join(", ")}`;
    for (const [field, min, max] of [["line", 3, 250], ["area", 2, 120], ["city", 2, 100], ["state", 2, 100], ["pincode", 2, 20], ["country", 2, 80]]) {
        if (typeof address[field] !== "string" || address[field].trim().length < min || address[field].trim().length > max) return `${field} must contain ${min}–${max} characters`;
    }
    for (const [field, max] of Object.entries({ name: 80, phone: 40, line2: 250, country: 80, landmark: 150, instructions: 500 })) {
        if (address[field] !== undefined && (typeof address[field] !== "string" || address[field].trim().length > max)) return `${field} must be text with at most ${max} characters`;
    }
    if (address.label !== undefined && !["home", "office", "other"].includes(address.label)) return "label must be home, office, or other";
    if (address.phone && address.phone.replace(/\D/g, "").length < 7) return "address.phone must contain at least 7 digits";
    if (addressSnapshot(address).length > 500) return "The complete service address must be 500 characters or fewer";
    return null;
};
const addressIdentity = (address) => [address.line, address.line2, address.area, address.city, address.state, address.pincode]
    .map((part) => String(part ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|");
const addressSnapshot = (address) => [address.line, address.line2, address.area, address.city, address.state, address.pincode, address.country, address.landmark && `Landmark: ${address.landmark}`, address.instructions && `Instructions: ${address.instructions}`]
    .filter(Boolean).join(", ");
const confirmBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    const body = req.body ?? {};
    const unknown = Object.keys(body).filter((field) => field !== "note");
    if (unknown.length) return res.status(400).json(new ApiError(400, "Unsupported confirmation fields", unknown));
    const note = typeof body.note === "string" ? body.note.trim() : "Booking confirmed by admin";
    if (!note || note.length > 500) return res.status(400).json(new ApiError(400, "Confirmation note must contain 1–500 characters", []));
    try {
        const booking = await confirmBookingWorkflow(req.params.id, req.user.id, note);
        return sendApiResponse(res, 200, "Booking confirmed successfully", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to confirm booking");
    }
};


const cancelBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => key !== "reason")) return res.status(400).json(new ApiError(400, "Only reason is accepted", []));
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.trim().length > 500) return res.status(400).json(new ApiError(400, "Cancellation reason must contain 5–500 characters", []));
    try {
        const booking = await cancelBookingWorkflow(req.params.id, req.user.id, body.reason);
        return sendApiResponse(res, 200, "Booking cancelled successfully", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to cancel booking");
    }
};

const closeBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    const body = req.body ?? {};
    if (Object.keys(body).some((key) => key !== "reason")) return res.status(400).json(new ApiError(400, "Only reason is accepted", []));
    if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.trim().length > 500) return res.status(400).json(new ApiError(400, "Closure reason must contain 5–500 characters", []));
    try {
        const booking = await closeBookingWorkflow(req.params.id, req.user.id, body.reason);
        return sendApiResponse(res, 200, "Booking closed successfully", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to close booking");
    }
};

const addBookingAdditionalItem = async (req, res) => {
    if (!["admin", "manager"].includes(req.user?.role)) return res.status(403).json(new ApiError(403, "Only admins or managers can change booking pricing", []));
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    try {
        const booking = await addAdditionalItem({ bookingId: req.params.id, body: req.body, actor: req.user });
        return sendApiResponse(res, 201, "Additional price item added", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to add booking price item");
    }
};

const finalizeAdminBookingPrice = async (req, res) => {
    if (!["admin", "manager"].includes(req.user?.role)) return res.status(403).json(new ApiError(403, "Only admins or managers can finalize booking pricing", []));
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    if (Object.keys(req.body ?? {}).length) return res.status(400).json(new ApiError(400, "Price finalization does not accept a payload", []));
    try {
        const booking = await finalizeBookingPrice({ bookingId: req.params.id, actor: req.user });
        return sendApiResponse(res, 200, "Booking price finalized", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to finalize booking price");
    }
};

const isValidId = (id) => mongoose.isObjectIdOrHexString(id);
const populateBooking = (query) => query
    .populate({
        path: "customer",
        select: "firstName lastname phone email employeeFeedback complaints reviews",
        populate: { path: "employeeFeedback.employee", select: "firstname lastname" },
    })
    .populate("category", "categoryname")
    .populate("service", "servicename")
    .populate("assignedTo", "firstname lastname phone")
    .populate("assignments.employee", "firstname lastname phone")
    .populate("assignments.assignedBy", "firstname lastname")
    .populate("statusHistory.changedBy", "firstname lastname role")
    .populate("additionalItems.addedBy", "firstname lastname role")
    .populate("priceFinalizedBy", "firstname lastname")
    .populate("lead", "firstname lastname email phone status")
    .populate("complaints", "complaintNumber subject status priority createdAt assignedTo")
    .populate("customerReview", "rating title message status businessResponse createdAt");

// Confirmed leads appear in this endpoint until a booking is created for them.
const getEligibleLeads = async (_req, res) => {
    try {
        const bookings = await Booking.find({ lead: { $ne: null } }).select("lead").lean();
        const bookedLeadIds = bookings.map((booking) => booking.lead);
        const leads = await Lead.find({ status: "confirmed", booking: null, _id: { $nin: bookedLeadIds } })
            .populate("category", "categoryname")
            .populate("services", "servicename")
            .sort({ updatedAt: -1 });
        return sendApiResponse(res, 200, "Confirmed leads available for booking", leads);
    } catch (error) {
        return sendError(res, error, "Failed to retrieve confirmed leads");
    }
};

const createBookingFromLead = async (req, res) => {
    const { leadId } = req.params;
    if (!isValidId(leadId)) return res.status(400).json(new ApiError(400, "Invalid lead id", []));

    const { scheduleAt, address, customerAddressId, amount, notes } = req.body ?? {};
    const unknownFields = Object.keys(req.body ?? {}).filter((field) => !["scheduleAt", "address", "customerAddressId", "amount", "notes"].includes(field));
    if (unknownFields.length) return res.status(400).json(new ApiError(400, "Unsupported booking fields", unknownFields));
    const scheduledDate = scheduleAt ? new Date(scheduleAt) : undefined;
    if (scheduleAt && Number.isNaN(scheduledDate.getTime())) return res.status(400).json(new ApiError(400, "A valid scheduleAt date is required", []));
    if (address && customerAddressId) return res.status(400).json(new ApiError(400, "Provide either address text or customerAddressId, not both", []));
    if (address !== undefined && address !== "" && (typeof address !== "string" || !address.trim() || address.trim().length > 500)) return res.status(400).json(new ApiError(400, "Service address must contain 1–500 characters", []));
    if (customerAddressId && !isValidId(customerAddressId)) return res.status(400).json(new ApiError(400, "Invalid customerAddressId", []));
    if (amount !== undefined && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) return res.status(400).json(new ApiError(400, "Amount must be a non-negative number", []));
    if (notes !== undefined && (typeof notes !== "string" || notes.trim().length > 2000)) return res.status(400).json(new ApiError(400, "notes must be text with at most 2000 characters", []));

    let createdCustomerId;
    let createdBookingId;
    try {
        const lead = await Lead.findById(leadId);
        if (!lead) return res.status(404).json(new ApiError(404, "Lead not found", []));
        if (lead.status !== "confirmed") return res.status(409).json(new ApiError(409, "Only confirmed leads can be converted into bookings", []));
        if (lead.booking) return res.status(409).json(new ApiError(409, "This lead already has a booking", []));

        const [category, service] = await Promise.all([
            Category.findById(lead.category),
            Service.findById(lead.services),
        ]);
        if (!category || !category.isActive || category.isDeleted) return res.status(400).json(new ApiError(400, "Lead category is unavailable", []));
        if (!service || !service.isActive) return res.status(400).json(new ApiError(400, "Lead service is unavailable", []));
        if (String(service.category) !== String(category._id)) return res.status(400).json(new ApiError(400, "Lead service does not belong to its category", []));
        const startingAmount = Number(amount ?? service.staringPrice ?? 0);

        const resolved = await customerService.resolveCustomer({
            firstName: lead.firstname,
            lastname: lead.lastname,
            email: lead.email,
            phone: lead.phone,
            source: "lead",
            leadId: lead._id,
            actorId: req.user.id,
            returnMeta: true,
        });
        const customer = resolved.customer;
        if (resolved.created) createdCustomerId = customer._id;
        let serviceAddress = address?.trim();
        if (customerAddressId) {
            const savedAddress = await customerService.getCustomerAddress(customer._id, customerAddressId);
            serviceAddress = savedAddress.address?.trim() || [savedAddress.line, savedAddress.line2, savedAddress.area, savedAddress.city, savedAddress.state, savedAddress.pincode].filter(Boolean).join(", ");
        }

        const booking = await Booking.create({
            lead: lead._id,
            customer: customer._id,
            category: category._id,
            service: service._id,
            servicename: service.servicename,
            address: serviceAddress || undefined,
            customerAddressId: customerAddressId ?? null,
            ...(scheduledDate ? { scheduleAt: scheduledDate } : {}),
            baseAmount: startingAmount,
            amount: startingAmount,
            notes,
            status: "pending",
        });
        createdBookingId = booking._id;

        const updatedLead = await Lead.findOneAndUpdate(
            { _id: lead._id, status: "confirmed", booking: null },
            { $set: { booking: booking._id } },
            { new: true },
        );
        if (!updatedLead) {
            await Booking.findByIdAndDelete(booking._id);
            if (createdCustomerId) await Customer.findByIdAndDelete(createdCustomerId);
            return res.status(409).json(new ApiError(409, "Lead changed while the booking was being created. Refresh and retry.", []));
        }

        await customerService.linkBooking(customer._id, booking._id);
        const result = await populateBooking(Booking.findById(booking._id));
        return sendApiResponse(res, 201, "Booking created from confirmed lead", result);
    } catch (error) {
        if (createdBookingId) {
            const failedBooking = await Booking.findByIdAndDelete(createdBookingId).catch(() => null);
            if (failedBooking?.lead) {
                await Lead.updateOne({ _id: failedBooking.lead, booking: failedBooking._id }, { $set: { booking: null } }).catch(() => {});
            }
            if (failedBooking?.customer) await Customer.updateOne({ _id: failedBooking.customer }, { $pull: { allbookings: failedBooking._id } }).catch(() => {});
        }
        if (createdCustomerId) await Customer.findByIdAndDelete(createdCustomerId).catch(() => {});
        return sendError(res, error, "Failed to create booking from lead");
    }
};

// Create an admin-entered booking for a customer who called directly.
const createBooking = async (req, res) => {
    const body = req.body ?? {};
    const customerInput = body.customer;
    const scheduleAt = new Date(body.scheduleAt);
    if (!customerInput || typeof customerInput !== "object") return res.status(400).json(new ApiError(400, "Customer details are required", []));
    const { firstName, lastname = "", email, phone } = customerInput;
    if (![firstName, phone, body.category, body.service].every((value) => typeof value === "string" && value.trim())) {
        return res.status(400).json(new ApiError(400, "Customer name and phone, category, and service are required", []));
    }
    const hasAddressObject = body.address !== undefined;
    const hasSavedAddress = Boolean(body.customerAddressId);
    if (hasAddressObject === hasSavedAddress) return res.status(400).json(new ApiError(400, "Provide either a complete address object or customerAddressId", []));
    if (hasAddressObject) {
        const addressError = validateBookingAddress(body.address);
        if (addressError) return res.status(400).json(new ApiError(400, addressError, []));
    }
    if (body.customerAddressId && !isValidId(body.customerAddressId)) return res.status(400).json(new ApiError(400, "Invalid customerAddressId", []));
    if (email !== undefined && (typeof email !== "string" || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))) return res.status(400).json(new ApiError(400, "Customer email must be valid when provided", []));
    if (Object.keys(customerInput).some((key) => !["firstName", "lastname", "email", "phone"].includes(key))) return res.status(400).json(new ApiError(400, "Unsupported customer fields", Object.keys(customerInput).filter((key) => !["firstName", "lastname", "email", "phone"].includes(key))));
    if (Number.isNaN(scheduleAt.getTime())) return res.status(400).json(new ApiError(400, "A valid scheduleAt date is required", []));
    const allowedBookingFields = ["customer", "scheduleAt", "category", "service", "address", "customerAddressId", "amount", "notes"];
    const unsupportedBookingFields = Object.keys(body).filter((key) => !allowedBookingFields.includes(key));
    if (unsupportedBookingFields.length) return res.status(400).json(new ApiError(400, "Unsupported booking fields", unsupportedBookingFields));
    if (!isValidId(body.category) || !isValidId(body.service)) return res.status(400).json(new ApiError(400, "Valid category and service IDs are required", []));

    let newCustomerId;
    let newBookingId;
    let newAddressId;
    let resolvedCustomerId;
    try {
        const [category, service] = await Promise.all([Category.findById(body.category), Service.findById(body.service)]);
        if (!category || !category.isActive || category.isDeleted) return res.status(400).json(new ApiError(400, "Category is unavailable", []));
        if (!service || !service.isActive || String(service.category) !== String(category._id)) return res.status(400).json(new ApiError(400, "Service is unavailable for the selected category", []));
        const startingAmount = Number(body.amount ?? service.staringPrice ?? 0);
        if (!Number.isFinite(startingAmount) || startingAmount < 0) return res.status(400).json(new ApiError(400, "Amount must be a non-negative number", []));

        const resolved = await customerService.resolveCustomer({ firstName, lastname, email: email?.trim().toLowerCase(), phone, source: "phone", actorId: req.user.id, returnMeta: true });
        const customer = resolved.customer;
        resolvedCustomerId = customer._id;
        if (resolved.created) newCustomerId = customer._id;
        let savedAddress;
        if (body.customerAddressId) {
            savedAddress = await customerService.getCustomerAddress(customer._id, body.customerAddressId);
        } else {
            const duplicate = customer.address.find((entry) => !entry.isDeleted && addressIdentity(entry) === addressIdentity(body.address));
            if (duplicate) savedAddress = duplicate;
            else {
                savedAddress = await customerService.addCustomerAddress(customer._id, body.address, req.user.id);
                newAddressId = savedAddress._id;
            }
        }
        const serviceAddress = addressSnapshot(savedAddress);
        const booking = await Booking.create({
            customer: customer._id,
            category: category._id,
            service: service._id,
            servicename: service.servicename,
            address: serviceAddress,
            customerAddressId: savedAddress._id,
            scheduleAt,
            baseAmount: startingAmount,
            amount: startingAmount,
            notes: body.notes,
        });
        newBookingId = booking._id;
        await customerService.linkBooking(customer._id, booking._id);
        return sendApiResponse(res, 201, "Booking created successfully", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        if (newBookingId) {
            const failedBooking = await Booking.findByIdAndDelete(newBookingId).catch(() => null);
            if (failedBooking?.customer) await Customer.updateOne({ _id: failedBooking.customer }, { $pull: { allbookings: failedBooking._id } }).catch(() => {});
        }
        if (newCustomerId) await Customer.findByIdAndDelete(newCustomerId).catch(() => {});
        else if (newAddressId && resolvedCustomerId) await customerService.deleteCustomerAddress(resolvedCustomerId, newAddressId, req.user.id).catch(() => {});
        return sendError(res, error, "Failed to create booking");
    }
};

const getBookings = async (req, res) => {
    try {
        const filter = {};
        if (req.query.status) {
            if (!bookingStatuses.has(req.query.status)) return res.status(400).json(new ApiError(400, "Invalid booking status", [...bookingStatuses]));
            filter.status = req.query.status;
        }
        if (req.query.customerId) {
            if (!isValidId(req.query.customerId)) return res.status(400).json(new ApiError(400, "Invalid customer id", []));
            filter.customer = req.query.customerId;
        }
        if (req.query.from || req.query.to) {
            filter.scheduleAt = {};
            if (req.query.from) filter.scheduleAt.$gte = new Date(req.query.from);
            if (req.query.to) filter.scheduleAt.$lte = new Date(req.query.to);
            if (Object.values(filter.scheduleAt).some((date) => Number.isNaN(date.getTime()))) return res.status(400).json(new ApiError(400, "Invalid schedule date filter", []));
        }
        const bookings = await populateBooking(Booking.find(filter).sort({ scheduleAt: 1 }));
        return sendApiResponse(res, 200, "Bookings retrieved successfully", bookings);
    } catch (error) {
        return sendError(res, error, "Failed to retrieve bookings");
    }
};

const getBookingById = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    try {
        const booking = await populateBooking(Booking.findById(req.params.id));
        if (!booking) return res.status(404).json(new ApiError(404, "Booking not found", []));
        return sendApiResponse(res, 200, "Booking retrieved successfully", booking);
    } catch (error) {
        return sendError(res, error, "Failed to retrieve booking");
    }
};

const assignBooking = async (req, res) => {
    if (!["admin", "manager"].includes(req.user?.role)) {
        return res.status(403).json(new ApiError(403, "Only admins or managers can assign bookings", []));
    }
    const { id } = req.params;
    const { employeeId, note } = req.body ?? {};
    if (!isValidId(id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    if (!isValidId(employeeId)) return res.status(400).json(new ApiError(400, "A valid employeeId is required", []));
    if (note !== undefined && (typeof note !== "string" || note.trim().length > 500)) {
        return res.status(400).json(new ApiError(400, "Assignment note must be 500 characters or fewer", []));
    }
    const unknownFields = Object.keys(req.body ?? {}).filter((field) => !["employeeId", "note"].includes(field));
    if (unknownFields.length) return res.status(400).json(new ApiError(400, "Unsupported assignment fields", unknownFields));

    try {
        const [booking, employee] = await Promise.all([
            Booking.findById(id).select("status assignedTo scheduleAt service address assignments"),
            User.findOne({ _id: employeeId, role: "employee", isActive: true }).select("_id"),
        ]);
        if (!booking) return res.status(404).json(new ApiError(404, "Booking not found", []));
        if (!employee) return res.status(404).json(new ApiError(404, "Employee not found", []));
        if (!["confirmed", "assigned", "accepted"].includes(booking.status)) {
            return res.status(409).json(new ApiError(409, "Only confirmed bookings can be assigned or reassigned", []));
        }
        if (String(booking.assignedTo) === String(employee._id)) {
            return res.status(409).json(new ApiError(409, "This employee is already assigned to the booking", []));
        }
        if (!booking.scheduleAt || !booking.address?.trim()) {
            return res.status(409).json(new ApiError(409, "Add the booking schedule and service address before assigning an employee", []));
        }
        const service = await Service.findById(booking.service).select("durationMinutes");
        await assertEmployeeAvailableForBooking({
            userId: employee._id,
            bookingId: booking._id,
            scheduleAt: booking.scheduleAt,
            durationMinutes: service?.durationMinutes ?? 60,
            serviceId: booking.service,
            address: booking.address,
        });

        const previousAssignee = booking.assignedTo ?? null;
        const update = {
            $set: { assignedTo: employee._id, status: "assigned" },
            $push: {
                assignments: {
                    employee: employee._id,
                    assignedBy: req.user.id,
                    action: previousAssignee ? "reassigned" : "assigned",
                    note: typeof note === "string" ? note.trim() : undefined,
                },
                statusHistory: {
                    status: "assigned",
                    message: previousAssignee ? "Booking reassigned to another employee" : "Booking assigned to an employee",
                    changedBy: req.user.id,
                },
            },
        };
        const options = { new: true, runValidators: true };
        if (previousAssignee) {
            update.$set["assignments.$[previous].response"] = "reassigned";
            update.$set["assignments.$[previous].respondedAt"] = new Date();
            update.$set["assignments.$[previous].responseReason"] = typeof note === "string" ? note.trim() : "Reassigned by admin";
            options.arrayFilters = [{ "previous.employee": previousAssignee, "previous.response": { $in: ["pending", "accepted"] } }];
        }
        const updated = await Booking.findOneAndUpdate(
            { _id: id, status: booking.status, assignedTo: previousAssignee },
            update,
            options,
        );
        if (!updated) {
            return res.status(409).json(new ApiError(409, "Booking assignment changed while this update was being saved. Reload and try again.", []));
        }

        await recordEmployeeStat(employee._id, "totalAssigned");
        const previousWasAccepted = booking.assignments.some((assignment) => String(assignment.employee) === String(previousAssignee) && assignment.response === "accepted");
        if (previousAssignee && previousWasAccepted) await refreshEmployeeAvailability(previousAssignee);

        return sendApiResponse(res, 200, "Booking assigned successfully", await populateBooking(Booking.findById(updated._id)));
    } catch (error) {
        return sendError(res, error, "Failed to assign booking");
    }
};

const updateBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    const allowed = ["scheduleAt", "address", "notes"];
    const body = req.body ?? {};
    const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
    if (unknown.length) return res.status(400).json(new ApiError(400, "Unsupported booking fields", unknown));
    if (!Object.keys(body).length) return res.status(400).json(new ApiError(400, "At least one editable booking field is required", []));
    if (body.address !== undefined && (typeof body.address !== "string" || !body.address.trim() || body.address.trim().length > 500)) return res.status(400).json(new ApiError(400, "address must contain 1–500 characters", []));
    if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 2000)) return res.status(400).json(new ApiError(400, "notes must be text with at most 2000 characters", []));
    const updates = { ...body };
    if (updates.scheduleAt !== undefined) {
        updates.scheduleAt = new Date(updates.scheduleAt);
        if (Number.isNaN(updates.scheduleAt.getTime())) return res.status(400).json(new ApiError(400, "Invalid scheduleAt date", []));
    }
    const changesScheduling = body.scheduleAt !== undefined || body.address !== undefined;
    try {
        const existing = await Booking.findById(req.params.id).select("status assignedTo");
        if (!existing) return res.status(404).json(new ApiError(404, "Booking not found", []));
        if (changesScheduling && (!['pending', 'confirmed'].includes(existing.status) || existing.assignedTo)) return res.status(409).json(new ApiError(409, "Schedule and address can only change before employee assignment; reassign through the availability-checked assignment workflow", []));
        const filter = { _id: req.params.id };
        if (changesScheduling) Object.assign(filter, { status: { $in: ['pending', 'confirmed'] }, assignedTo: null });
        const booking = await Booking.findOneAndUpdate(filter, { $set: updates }, { new: true, runValidators: true });
        if (!booking) return res.status(409).json(new ApiError(409, "Booking changed while the update was being saved. Reload and retry.", []));
        return sendApiResponse(res, 200, "Booking updated successfully", await populateBooking(Booking.findById(booking._id)));
    } catch (error) {
        return sendError(res, error, "Failed to update booking");
    }
};

const deleteBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    try {
        const booking = await Booking.findOneAndUpdate({
            _id: req.params.id,
            status: { $in: ["pending", "confirmed"] },
            assignedTo: null,
        }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: req.user.id } }, { new: true, runValidators: true });
        if (!booking) {
            const existing = await Booking.findById(req.params.id).select("status assignedTo");
            if (!existing) return res.status(404).json(new ApiError(404, "Booking not found", []));
            return res.status(409).json(new ApiError(409, "Only unassigned pending or confirmed bookings can be deleted; preserve assigned or completed service history", []));
        }
        return sendApiResponse(res, 200, "Booking archived successfully", { id: booking._id, isDeleted: true, deletedAt: booking.deletedAt });
    } catch (error) {
        return sendError(res, error, "Failed to delete booking");
    }
};


const restoreBooking = async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(400).json(new ApiError(400, "Invalid booking id", []));
    if (Object.keys(req.body ?? {}).length) return res.status(400).json(new ApiError(400, "Booking restore does not accept a payload", []));
    try {
        const booking = await Booking.findOneAndUpdate({ _id: req.params.id, isDeleted: true, status: { $in: ["pending", "confirmed"] }, assignedTo: null }, { $set: { isDeleted: false, deletedAt: null, deletedBy: null } }, { new: true, runValidators: true });
        if (!booking) return res.status(404).json(new ApiError(404, "Archived, unassigned pending or confirmed booking not found", []));
        return sendApiResponse(res, 200, "Booking restored", await populateBooking(Booking.findById(booking._id)));
    } catch (error) { return sendError(res, error, "Failed to restore booking"); }
};

module.exports = { getEligibleLeads, createBookingFromLead, createBooking, confirmBooking, cancelBooking, closeBooking, getBookings, getBookingById, assignBooking, addBookingAdditionalItem, finalizeAdminBookingPrice, updateBooking, deleteBooking, restoreBooking };
