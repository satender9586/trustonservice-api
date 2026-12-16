const Booking = require("../models/booking.model");
const ApiError = require("../utils/ApiError");

const editableStatuses = new Set(["pending", "confirmed", "assigned", "accepted", "on_the_way", "inprogress"]);
const inspectionStatuses = new Set(["accepted", "on_the_way", "inprogress"]);

const buildAdditionalItem = (body, actor) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new ApiError(400, "A JSON object is required");
    }
    const allowed = ["name", "description", "quantity", "unitPrice", "customerApproved", "approvalNote"];
    const unknown = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unknown.length) throw new ApiError(400, "Unsupported price item fields", unknown);

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const approvalNote = typeof body.approvalNote === "string" ? body.approvalNote.trim() : "";
    const quantity = Number(body.quantity);
    const unitPrice = Number(body.unitPrice);
    if (name.length < 2 || name.length > 100) throw new ApiError(400, "Item name must be between 2 and 100 characters");
    if (description.length > 500) throw new ApiError(400, "Item description cannot exceed 500 characters");
    if (!Number.isFinite(quantity) || quantity < 0.01 || quantity > 1000) throw new ApiError(400, "Quantity must be between 0.01 and 1000");
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 10000000) throw new ApiError(400, "Unit price must be between 0 and 10000000");
    if (body.customerApproved !== true || approvalNote.length < 5 || approvalNote.length > 500) {
        throw new ApiError(400, "Customer approval and a 5–500 character approval note are required before adding a charge");
    }

    const lineTotal = Math.round((quantity * unitPrice + Number.EPSILON) * 100) / 100;
    return {
        name,
        description,
        quantity,
        unitPrice,
        lineTotal,
        customerApproved: true,
        approvalNote,
        addedBy: actor.id,
        addedByRole: actor.role,
    };
};

const addAdditionalItem = async ({ bookingId, bookingFilter = {}, body, actor }) => {
    const item = buildAdditionalItem(body, actor);
    const booking = await Booking.findOne({ _id: bookingId, ...bookingFilter }).select("status amount baseAmount additionalItems priceFinalized");
    if (!booking) throw new ApiError(404, "Booking not found or not assigned to you");
    if (!editableStatuses.has(booking.status)) throw new ApiError(409, "Additional charges can only be added before the booking is completed");
    if (booking.priceFinalized) throw new ApiError(409, "The booking price has been finalized and cannot be changed");

    const currentAmount = Number(booking.amount ?? 0);
    const nextAmount = Math.round((currentAmount + item.lineTotal + Number.EPSILON) * 100) / 100;
    const setValues = { amount: nextAmount };
    if (booking.baseAmount === undefined || booking.baseAmount === null) {
        const existingItemsTotal = (booking.additionalItems ?? []).reduce((total, entry) => total + Number(entry.lineTotal || 0), 0);
        setValues.baseAmount = Math.max(0, Math.round((currentAmount - existingItemsTotal + Number.EPSILON) * 100) / 100);
    }
    const updated = await Booking.findOneAndUpdate(
        {
            _id: bookingId,
            ...bookingFilter,
            status: booking.status,
            amount: booking.amount,
            priceFinalized: { $ne: true },
        },
        { $push: { additionalItems: item }, $set: setValues },
        { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Booking price changed while this item was being added. Reload and retry");
    return updated;
};

const finalizeBookingPrice = async ({ bookingId, bookingFilter = {}, actor }) => {
    const booking = await Booking.findOne({ _id: bookingId, ...bookingFilter }).select("status priceFinalized");
    if (!booking) throw new ApiError(404, "Booking not found or not assigned to you");
    if (!inspectionStatuses.has(booking.status)) throw new ApiError(409, "Price can be finalized after the employee accepts the booking and begins inspection");
    if (booking.priceFinalized) throw new ApiError(409, "Booking price is already finalized");

    const finalizedAt = new Date();
    const updated = await Booking.findOneAndUpdate(
        { _id: bookingId, ...bookingFilter, status: booking.status, priceFinalized: { $ne: true } },
        { $set: { priceFinalized: true, priceFinalizedBy: actor.id, priceFinalizedAt: finalizedAt } },
        { new: true, runValidators: true },
    );
    if (!updated) throw new ApiError(409, "Booking price changed while it was being finalized. Reload and retry");
    return updated;
};

module.exports = { addAdditionalItem, finalizeBookingPrice };
