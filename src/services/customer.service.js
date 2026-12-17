const mongoose = require("mongoose");
const Customer = require("../models/customer.model");
const Booking = require("../models/booking.model");
const Lead = require("../models/lead.model");
const Complaint = require("../models/complient.models");
const Review = require("../models/review.model");
const Payment = require("../models/payment.model");
const User = require("../models/user.model");
const ApiError = require("../utils/ApiError");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizePhone = (value) => String(value ?? "").replace(/\D/g, "");
const makePhoneRegex = (phone) => normalizePhone(phone).split("").map(escapeRegex).join("\\D*");
const cleanIdentity = ({ phone, email }) => ({
    phone: typeof phone === "string" ? phone.trim() : phone,
    phoneNormalized: normalizePhone(phone),
    email: typeof email === "string" && email.trim() ? email.trim().toLowerCase() : undefined,
});

const findIdentityMatch = async ({ phone, email }, excludeId) => {
    const identity = cleanIdentity({ phone, email });
    const or = [];
    if (identity.phoneNormalized.length >= 7) {
        or.push({ phoneNormalized: identity.phoneNormalized });
        // Legacy customer records predate phoneNormalized. Match common display punctuation too.
        or.push({ phone: { $regex: `${makePhoneRegex(identity.phone)}$` } });
    }
    if (identity.email) or.push({ email: identity.email });
    if (!or.length) return null;
    const filter = { $or: or, ...(excludeId ? { _id: { $ne: excludeId } } : {}) };
    const matches = await Customer.find(filter).select("_id phone email isActive isDeleted").limit(3);
    if (matches.length > 1) throw new ApiError(409, "Phone or email matches multiple customer records; resolve duplicate records before continuing");
    return matches[0] ?? null;
};

const assertUniqueIdentity = async (input, excludeId) => {
    const match = await findIdentityMatch(input, excludeId);
    if (match) throw new ApiError(409, match.isDeleted ? "A customer with this phone or email is archived" : "A customer with this phone or email already exists");
};

const findLinkedCustomerAccount = async (customer) => {
    const [phoneAccount, emailAccount] = await Promise.all([
        User.findOne({ role: "customer", phone: { $regex: `${makePhoneRegex(customer.phone)}$` } }),
        customer.email ? User.findOne({ role: "customer", email: customer.email }) : null,
    ]);
    if (phoneAccount && emailAccount && !phoneAccount._id.equals(emailAccount._id)) throw new ApiError(409, "Customer phone and email map to different login accounts; reconcile them before editing contacts");
    return phoneAccount ?? emailAccount;
};

const findAccountForIdentity = async ({ phone, email }) => {
    const [phoneAccount, emailAccount] = await Promise.all([
        phone ? User.findOne({ role: "customer", phone: { $regex: `${makePhoneRegex(phone)}$` } }) : null,
        email ? User.findOne({ role: "customer", email: String(email).trim().toLowerCase() }) : null,
    ]);
    if (phoneAccount && emailAccount && !phoneAccount._id.equals(emailAccount._id)) throw new ApiError(409, "Customer phone and email belong to different login accounts");
    const account = phoneAccount ?? emailAccount;
    if (account && normalizePhone(account.phone) !== normalizePhone(phone)) throw new ApiError(409, "This email is registered with a different phone number");
    if (account && email && account.email.toLowerCase() !== String(email).trim().toLowerCase()) throw new ApiError(409, "This phone is registered with a different email address");
    return account;
};

const assertUserContactAvailable = async ({ email, phone }, userId) => {
    const contacts = [];
    if (email) contacts.push({ email });
    if (phone) contacts.push({ phone: { $regex: `${makePhoneRegex(phone)}$` } });
    const conflicts = contacts.length
        ? await User.findOne({ role: "customer", ...(userId ? { _id: { $ne: userId } } : {}), $or: contacts }).select("_id")
        : null;
    if (conflicts) throw new ApiError(409, "The updated customer phone or email belongs to another login account");
};

const paginateQuery = async ({ Model, query, filter, page, limit, sort = { createdAt: -1 } }) => {
    const [items, total] = await Promise.all([
        query(filter).sort(sort).skip((page - 1) * limit).limit(limit),
        Model.countDocuments(filter),
    ]);
    return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

const listCustomers = async ({ page = 1, limit = 20, search, isActive, source, from, to, includeArchived = false } = {}) => {
    const filter = includeArchived ? {} : { isDeleted: { $ne: true } };
    if (isActive !== undefined) filter.isActive = isActive;
    if (source) filter.source = source;
    if (search) {
        const safe = new RegExp(escapeRegex(search), "i");
        filter.$or = [{ firstName: safe }, { lastname: safe }, { email: safe }, { phone: safe }, { customerNumber: safe }];
    }
    if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    const result = await paginateQuery({ Model: Customer, query: (criteria) => Customer.find(criteria).select("customerNumber firstName lastname phone email address source tags isActive createdAt updatedAt"), filter, page, limit, sort: { updatedAt: -1 } });
    const ids = result.items.map((customer) => customer._id);
    const [bookingStats, complaintStats, reviewStats] = await Promise.all([
        Booking.aggregate([
            { $match: { customer: { $in: ids } } },
            { $group: {
                _id: "$customer",
                count: { $sum: 1 },
                totalSpent: { $sum: { $ifNull: ["$paidamount", 0] } },
                outstanding: { $sum: { $max: [{ $subtract: [{ $ifNull: ["$amount", 0] }, { $ifNull: ["$paidamount", 0] }] }, 0] } },
                lastBookingAt: { $max: "$scheduleAt" },
            } },
        ]),
        Complaint.aggregate([
            { $match: { customer: { $in: ids } } },
            { $group: {
                _id: "$customer",
                count: { $sum: 1 },
                open: { $sum: { $cond: [{ $in: ["$status", ["open", "in_progress", "escalated", "reopened"]] }, 1, 0] } },
            } },
        ]),
        Review.aggregate([{ $match: { customer: { $in: ids }, status: "approved" } }, { $group: { _id: "$customer", count: { $sum: 1 }, averageRating: { $avg: "$rating" } } }]),
    ]);
    const byCustomer = (items) => new Map(items.map((item) => [String(item._id), item]));
    const bookingsByCustomer = byCustomer(bookingStats);
    const complaintsByCustomer = byCustomer(complaintStats);
    const reviewsByCustomer = byCustomer(reviewStats);
    result.items = result.items.map((customer) => ({
        ...customer.toObject(),
        metrics: {
            bookings: bookingsByCustomer.get(String(customer._id))?.count ?? 0,
            totalSpent: bookingsByCustomer.get(String(customer._id))?.totalSpent ?? 0,
            outstanding: bookingsByCustomer.get(String(customer._id))?.outstanding ?? 0,
            lastBookingAt: bookingsByCustomer.get(String(customer._id))?.lastBookingAt ?? null,
            complaints: complaintsByCustomer.get(String(customer._id))?.count ?? 0,
            openComplaints: complaintsByCustomer.get(String(customer._id))?.open ?? 0,
            reviews: reviewsByCustomer.get(String(customer._id))?.count ?? 0,
            averageRating: reviewsByCustomer.get(String(customer._id))?.averageRating ?? null,
        },
    }));
    return result;
};

const getCustomer = async (id) => {
    if (!mongoose.isObjectIdOrHexString(id)) throw new ApiError(400, "Invalid customer id");
    const customer = await Customer.findById(id)
        .populate("lead", "firstname lastname status createdAt")
        .populate("leads", "firstname lastname status createdAt")
        .populate("createdBy updatedBy", "firstname lastname email")
        .populate("employeeFeedback.booking", "booking status scheduleAt completedAt")
        .populate("employeeFeedback.employee", "firstname lastname");
    if (!customer) throw new ApiError(404, "Customer not found");
    const [bookings, bookingTotals, complaints, reviews, feedback] = await Promise.all([
        Booking.countDocuments({ customer: id }),
        Booking.aggregate([
            { $match: { customer: customer._id } },
            { $group: { _id: null, totalBilled: { $sum: { $ifNull: ["$amount", 0] } }, totalPaid: { $sum: { $ifNull: ["$paidamount", 0] } }, lastBookingAt: { $max: "$scheduleAt" } } },
        ]),
        Complaint.countDocuments({ customer: id }),
        Review.countDocuments({ customer: id }),
        Promise.resolve(customer.employeeFeedback.length),
    ]);
    const totals = bookingTotals[0] ?? { totalBilled: 0, totalPaid: 0, lastBookingAt: null };
    return { ...customer.toObject(), metrics: { bookings, totalBilled: totals.totalBilled, totalPaid: totals.totalPaid, outstanding: Math.max(totals.totalBilled - totals.totalPaid, 0), lastBookingAt: totals.lastBookingAt, complaints, reviews, employeeFeedback: feedback } };
};

const createCustomer = async (input, actorId) => {
    await assertUniqueIdentity(input);
    const account = await findAccountForIdentity(input);
    const customer = await Customer.create({ ...input, email: input.email ?? account?.email, createdBy: actorId, updatedBy: actorId });
    await linkMatchingLeads(customer, actorId);
    return getCustomer(customer._id);
};

const matchingLeadFilter = (customer) => {
    const or = [];
    if (customer.email) or.push({ email: customer.email });
    if (customer.phone) or.push({ phone: { $regex: `${makePhoneRegex(customer.phone)}$` } });
    return or.length ? { $or: or } : { _id: null };
};

const linkMatchingLeads = async (customer, actorId) => {
    const candidates = await Lead.find(matchingLeadFilter(customer)).select("_id customer");
    const leadIds = candidates.filter((lead) => !lead.customer || lead.customer.equals(customer._id)).map((lead) => lead._id);
    if (!leadIds.length) return;
    const [leadUpdate] = await Promise.all([
        Lead.updateMany({ _id: { $in: leadIds }, $or: [{ customer: null }, { customer: { $exists: false } }, { customer: customer._id }] }, { $set: { customer: customer._id } }),
    ]);
    if ((leadUpdate.matchedCount ?? leadUpdate.n) > 0) {
        customer.leads.addToSet(...leadIds);
        if (!customer.lead) customer.lead = leadIds[0];
        customer.updatedBy = actorId ?? customer.updatedBy;
        await customer.save();
    }
};

const linkLead = async (customerId, leadId, actorId) => {
    const [customer, lead] = await Promise.all([Customer.findOne({ _id: customerId, isDeleted: { $ne: true } }), Lead.findById(leadId).select("customer")]);
    if (!customer || !lead) throw new ApiError(404, "Customer or lead was not found while linking history");
    if (lead.customer && !lead.customer.equals(customer._id)) throw new ApiError(409, "This lead is already linked to a different customer profile");
    lead.customer = customer._id;
    await lead.save();
    customer.leads.addToSet(lead._id);
    if (!customer.lead) customer.lead = lead._id;
    customer.updatedBy = actorId ?? customer.updatedBy;
    await customer.save();
};

const updateCustomer = async (id, input, actorId) => {
    const customer = await Customer.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!customer) throw new ApiError(404, "Customer not found");
    await linkMatchingLeads(customer, actorId);
    if (input.phone !== undefined || Object.hasOwn(input, "email")) {
        await assertUniqueIdentity({ phone: input.phone ?? customer.phone, email: Object.hasOwn(input, "email") ? input.email : customer.email }, customer._id);
    }
    const oldAccount = (input.phone !== undefined || Object.hasOwn(input, "email") || input.firstName !== undefined || input.lastname !== undefined)
        ? await findLinkedCustomerAccount(customer)
        : null;
    if (input.phone !== undefined || Object.hasOwn(input, "email")) {
        await assertUserContactAvailable({ email: Object.hasOwn(input, "email") ? input.email : customer.email, phone: input.phone ?? customer.phone }, oldAccount?._id);
    }
    const oldAccountData = oldAccount ? { firstname: oldAccount.firstname, lastname: oldAccount.lastname, email: oldAccount.email, phone: oldAccount.phone } : null;
    if (oldAccount) {
        const nextEmail = Object.hasOwn(input, "email") ? input.email : customer.email;
        const nextPhone = input.phone ?? customer.phone;
        if (!nextEmail) throw new ApiError(409, "A linked login account requires an email address");
        await assertUserContactAvailable({ email: nextEmail, phone: nextPhone }, oldAccount._id);
        const nextFirstName = input.firstName ?? customer.firstName;
        const nextLastName = input.lastname ?? customer.lastname;
        if (nextFirstName.length > 50) throw new ApiError(400, "A customer with a login account must have a firstName of at most 50 characters");
        if (nextLastName && (nextLastName.length < 2 || nextLastName.length > 50)) throw new ApiError(400, "A linked account last name must contain 2–50 characters or be empty");
        if (input.firstName !== undefined) oldAccount.firstname = input.firstName;
        if (input.lastname !== undefined) oldAccount.lastname = input.lastname.trim() ? input.lastname : undefined;
        oldAccount.email = nextEmail;
        oldAccount.phone = nextPhone;
    }
    const customerSnapshot = Object.fromEntries(["firstName", "lastname", "phone", "phoneNormalized", "email", "notes", "tags", "source", "updatedBy"].map((field) => [field, customer[field]]));
    for (const field of ["firstName", "lastname", "phone", "email", "notes", "tags", "source"]) {
        if (Object.hasOwn(input, field)) customer[field] = input[field] || undefined;
    }
    customer.updatedBy = actorId;
    try {
        await customer.save();
        if (oldAccount) await oldAccount.save();
        await linkMatchingLeads(customer, actorId);
    } catch (error) {
        if (oldAccount && oldAccountData) {
            Object.assign(oldAccount, oldAccountData);
            await oldAccount.save().catch(() => {});
        }
        Object.assign(customer, customerSnapshot);
        await customer.save().catch(() => {});
        throw error;
    }
    return getCustomer(customer._id);
};

const setCustomerActive = async (id, isActive, actorId) => {
    const customer = await Customer.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!customer) throw new ApiError(404, "Customer not found");
    if (!isActive) {
        const [openBooking, openComplaint] = await Promise.all([
            Booking.exists({ customer: id, status: { $in: ["pending", "confirmed", "assigned", "accepted", "on_the_way", "inprogress"] } }),
            Complaint.exists({ customer: id, status: { $in: ["open", "in_progress", "escalated", "reopened"] } }),
        ]);
        if (openBooking || openComplaint) throw new ApiError(409, "Customer has an active booking or complaint; resolve it before deactivation");
    }
    const account = await findLinkedCustomerAccount(customer);
    const previousAccountActive = account?.isActive;
    if (account) { account.isActive = isActive; await account.save(); }
    customer.isActive = isActive;
    customer.updatedBy = actorId;
    try { await customer.save(); } catch (error) {
        if (account) { account.isActive = previousAccountActive; await account.save().catch(() => {}); }
        throw error;
    }
    return getCustomer(customer._id);
};

const archiveCustomer = async (id, actorId) => {
    const customer = await Customer.findById(id);
    if (!customer) throw new ApiError(404, "Customer not found");
    const [openBooking, openComplaint] = await Promise.all([
        Booking.exists({ customer: id, status: { $in: ["pending", "confirmed", "assigned", "accepted", "on_the_way", "inprogress"] } }),
        Complaint.exists({ customer: id, status: { $in: ["open", "in_progress", "escalated", "reopened"] } }),
    ]);
    if (openBooking || openComplaint) throw new ApiError(409, "Resolve active bookings and complaints before archiving this customer");
    customer.archivedWasActive = customer.isActive !== false;
    const account = await findLinkedCustomerAccount(customer);
    const previousAccountActive = account?.isActive;
    customer.archivedAccountWasActive = account ? account.isActive !== false : null;
    if (account) { account.isActive = false; await account.save(); }
    customer.isDeleted = true;
    customer.isActive = false;
    customer.deletedAt = new Date();
    customer.updatedBy = actorId;
    try { await customer.save(); } catch (error) {
        if (account) { account.isActive = previousAccountActive; await account.save().catch(() => {}); }
        throw error;
    }
    return customer;
};

const restoreCustomer = async (id, actorId) => {
    const customer = await Customer.findOne({ _id: id, isDeleted: true });
    if (!customer) throw new ApiError(404, "Archived customer not found");
    await assertUniqueIdentity(customer, customer._id);
    const account = await findLinkedCustomerAccount(customer);
    const previousAccountActive = account?.isActive;
    if (account) { account.isActive = customer.archivedAccountWasActive !== false; await account.save(); }
    customer.isDeleted = false;
    customer.isActive = customer.archivedWasActive !== false;
    customer.deletedAt = null;
    customer.archivedWasActive = null;
    customer.archivedAccountWasActive = null;
    customer.updatedBy = actorId;
    try { await customer.save(); } catch (error) {
        if (account) { account.isActive = previousAccountActive; await account.save().catch(() => {}); }
        throw error;
    }
    return getCustomer(customer._id);
};

const addressFields = ["label", "name", "phone", "line", "line2", "area", "city", "state", "pincode", "country", "landmark", "instructions", "address", "location", "isDefault"];
const getActiveCustomerDoc = async (id) => {
    const customer = await Customer.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!customer) throw new ApiError(404, "Customer not found");
    return customer;
};
const addressIdentity = (address) => [address.line, address.line2, address.area, address.city, address.state, address.pincode]
    .map((part) => String(part ?? "").trim().toLowerCase().replace(/\s+/g, " "))
    .join("|");
const addCustomerAddress = async (id, input, actorId) => {
    const customer = await getActiveCustomerDoc(id);
    if (customer.address.filter((address) => !address.isDeleted).length >= 20) throw new ApiError(409, "A customer can have at most 20 saved addresses");
    if (customer.address.some((address) => !address.isDeleted && addressIdentity(address) === addressIdentity(input))) throw new ApiError(409, "This address is already saved for the customer");
    if (input.isDefault) customer.address.forEach((address) => { if (!address.isDeleted) address.isDefault = false; });
    customer.address.push({ ...input, isDefault: input.isDefault ?? customer.address.every((address) => address.isDeleted || !address.isDefault) });
    customer.updatedBy = actorId;
    await customer.save();
    return customer.address.at(-1);
};
const updateCustomerAddress = async (id, addressId, input, actorId) => {
    const customer = await getActiveCustomerDoc(id);
    const address = customer.address.id(addressId);
    if (!address || address.isDeleted) throw new ApiError(404, "Customer address not found");
    if (input.isDefault === true) customer.address.forEach((item) => { if (!item.isDeleted) item.isDefault = false; });
    for (const field of addressFields) if (input[field] !== undefined) address[field] = input[field];
    if (customer.address.some((item) => !item.isDeleted && !item._id.equals(address._id) && addressIdentity(item) === addressIdentity(address))) throw new ApiError(409, "This address is already saved for the customer");
    customer.updatedBy = actorId;
    await customer.save();
    return address;
};
const setDefaultCustomerAddress = async (id, addressId, actorId) => updateCustomerAddress(id, addressId, { isDefault: true }, actorId);
const deleteCustomerAddress = async (id, addressId, actorId) => {
    const customer = await getActiveCustomerDoc(id);
    const address = customer.address.id(addressId);
    if (!address || address.isDeleted) throw new ApiError(404, "Customer address not found");
    const wasDefault = address.isDefault;
    address.isDeleted = true;
    address.deletedAt = new Date();
    address.deletedBy = actorId;
    address.isDefault = false;
    const activeAddresses = customer.address.filter((item) => !item.isDeleted);
    if (wasDefault && activeAddresses.length) activeAddresses[0].isDefault = true;
    customer.updatedBy = actorId;
    await customer.save();
    return { addressId, removed: true, defaultAddressId: activeAddresses.find((item) => item.isDefault)?._id ?? null };
};

const getCustomerAddress = async (customerId, addressId) => {
    const customer = await getActiveCustomerDoc(customerId);
    const address = customer.address.id(addressId);
    if (!address || address.isDeleted) throw new ApiError(404, "Customer address not found");
    return address;
};

const pageMeta = (page, limit, total) => ({ page, limit, total, pages: Math.ceil(total / limit) });
const section = async ({ Model, filter, page, limit, sort, populate }) => {
    let query = Model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit);
    for (const spec of populate) query = query.populate(spec);
    const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
    return { items, pagination: pageMeta(page, limit, total) };
};

const getCustomerHistory = async (id, { page = 1, limit = 10, type = "all" } = {}) => {
    const customer = await Customer.findById(id).select("firstName lastname phone email customerNumber lead leads employeeFeedback")
        .populate("employeeFeedback.booking", "booking status scheduleAt completedAt")
        .populate("employeeFeedback.employee", "firstname lastname");
    if (!customer) throw new ApiError(404, "Customer not found");
    const requested = new Set(type === "all" ? ["bookings", "leads", "complaints", "reviews", "payments", "employeeFeedback"] : [type]);
    const valid = ["bookings", "leads", "complaints", "reviews", "payments", "employeeFeedback"];
    if ([...requested].some((item) => !valid.includes(item))) throw new ApiError(400, `type must be one of: all, ${valid.join(", ")}`);
    const result = { customer: { _id: customer._id, customerNumber: customer.customerNumber, firstName: customer.firstName, lastname: customer.lastname }, history: {} };
    const jobs = [];
    if (requested.has("bookings")) jobs.push(section({ Model: Booking, filter: { customer: id }, page, limit, sort: { scheduleAt: -1 }, populate: [
        { path: "category", select: "categoryname" }, { path: "service", select: "servicename warrantyDays" }, { path: "assignedTo", select: "firstname lastname phone" }, { path: "complaints", select: "complaintNumber subject status priority" }, { path: "customerReview", select: "rating title status" },
    ] }).then((value) => { result.history.bookings = value; }));
    if (requested.has("leads")) jobs.push(section({ Model: Lead, filter: { $or: [{ customer: id }, { _id: { $in: [...customer.leads, ...(customer.lead ? [customer.lead] : [])] } }, ...[customer.email ? { email: customer.email } : null, customer.phone ? { phone: { $regex: `${makePhoneRegex(customer.phone)}$` } } : null].filter(Boolean)] }, page, limit, sort: { updatedAt: -1 }, populate: [
        { path: "category", select: "categoryname" }, { path: "services", select: "servicename" }, { path: "booking", select: "booking status scheduleAt" }, { path: "statushistory.changedby", select: "firstname lastname" },
    ] }).then((value) => { result.history.leads = value; }));
    if (requested.has("complaints")) jobs.push(section({ Model: Complaint, filter: { customer: id }, page, limit, sort: { createdAt: -1 }, populate: [
        { path: "booking", select: "booking status scheduleAt completedAt" }, { path: "service", select: "servicename" }, { path: "assignedTo", select: "firstname lastname phone" },
    ] }).then((value) => { result.history.complaints = value; }));
    if (requested.has("reviews")) jobs.push(section({ Model: Review, filter: { customer: id }, page, limit, sort: { createdAt: -1 }, populate: [
        { path: "booking", select: "booking status completedAt" }, { path: "service", select: "servicename" }, { path: "employee", select: "firstname lastname" }, { path: "moderatedBy", select: "firstname lastname" },
    ] }).then((value) => { result.history.reviews = value; }));
    if (requested.has("payments")) {
        const bookingIds = await Booking.find({ customer: id }).distinct("_id");
        jobs.push(section({ Model: Payment, filter: { booking: { $in: bookingIds } }, page, limit, sort: { createdAt: -1 }, populate: [
            { path: "booking", select: "booking amount paidamount paymentStatus status" }, { path: "collectedBy", select: "firstname lastname" },
        ] }).then((value) => { result.history.payments = value; }));
    }
    if (requested.has("employeeFeedback")) {
        const feedback = [...customer.employeeFeedback].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
        const start = (page - 1) * limit;
        result.history.employeeFeedback = { items: feedback.slice(start, start + limit), pagination: pageMeta(page, limit, feedback.length) };
    }
    await Promise.all(jobs);
    return result;
};

const resolveCustomer = async ({ firstName, lastname = "", email, phone, source = "other", leadId, actorId, returnMeta = false } = {}) => {
    const identity = cleanIdentity({ phone, email });
    if (!identity.phone || identity.phoneNormalized.length < 7) throw new ApiError(400, "A valid customer phone is required");
    const match = await findIdentityMatch(identity);
    const customer = match ? await Customer.findById(match._id) : null;
    if (customer) {
        if (customer.isDeleted === true || customer.isActive === false) throw new ApiError(409, "This customer record is inactive or archived");
        if (normalizePhone(customer.phone) !== identity.phoneNormalized) throw new ApiError(409, "This email belongs to a customer profile with a different phone number; update the customer profile before booking");
        if (identity.email && customer.email && identity.email !== customer.email) throw new ApiError(409, "This phone number is already registered with a different email address");
        if (!customer.email && identity.email) {
            const account = await findLinkedCustomerAccount(customer);
            if (account && account.email.toLowerCase() !== identity.email) throw new ApiError(409, "This customer login uses a different email address; update the customer profile before booking");
            customer.email = account?.email ?? identity.email;
        }
        if ((!customer.lastname || !customer.lastname.trim()) && lastname) customer.lastname = lastname.trim();
        if (!customer.lead && leadId) customer.lead = leadId;
        if (!customer.source || customer.source === "other") customer.source = source;
        customer.updatedBy = actorId;
        await customer.save();
        if (leadId) await linkLead(customer._id, leadId, actorId);
        await linkMatchingLeads(customer, actorId);
        return returnMeta ? { customer, created: false } : customer;
    }
    const account = await findAccountForIdentity(identity);
    const createdCustomer = await Customer.create({ firstName: firstName?.trim() || account?.firstname, lastname: lastname?.trim() || account?.lastname, email: identity.email ?? account?.email, phone: identity.phone, source, lead: leadId ?? null, createdBy: actorId, updatedBy: actorId });
    if (leadId) await linkLead(createdCustomer._id, leadId, actorId);
    await linkMatchingLeads(createdCustomer, actorId);
    return returnMeta ? { customer: createdCustomer, created: true } : createdCustomer;
};

const linkBooking = async (customerId, bookingId) => {
    const update = await Customer.updateOne({ _id: customerId, isDeleted: { $ne: true }, isActive: { $ne: false } }, { $addToSet: { allbookings: bookingId } });
    if ((update.matchedCount ?? update.n) !== 1) throw new ApiError(409, "Customer profile became inactive before booking could be linked");
};

module.exports = {
    listCustomers, getCustomer, createCustomer, updateCustomer, setCustomerActive, archiveCustomer, restoreCustomer,
    addCustomerAddress, updateCustomerAddress, setDefaultCustomerAddress, deleteCustomerAddress, getCustomerAddress,
    getCustomerHistory, resolveCustomer, linkBooking, linkLead, addressFields,
};
