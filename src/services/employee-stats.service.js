const Employee = require("../models/employee.model");
const Booking = require("../models/booking.model");

const recordEmployeeStat = async (userId, stat, availability) => {
    const allowedStats = new Set(["totalAssigned", "totalAccepted", "totalRejected", "totalCompleted"]);
    if (!allowedStats.has(stat)) throw new Error("Invalid employee statistic");
    const update = { $inc: { [`stats.${stat}`]: 1 } };
    if (availability === "available") {
        const hasActiveJob = await Booking.exists({ assignedTo: userId, status: { $in: ["accepted", "on_the_way", "inprogress"] } });
        update.$set = { availability: hasActiveJob ? "busy" : "available" };
    } else if (availability) update.$set = { availability };
    await Employee.updateOne({ user: userId }, update);
};

module.exports = { recordEmployeeStat };
