const mongoose = require("mongoose");
const AuditEvent = require("../models/audit-event.model");
const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const listAuditEvents = async (req, res) => {
  const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 50);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) return sendApiError(res, 400, "page must be positive and limit must be 1–100");
  const filter = {};
  if (req.query.actorId) { if (!mongoose.isObjectIdOrHexString(req.query.actorId)) return sendApiError(res, 400, "Invalid actorId"); filter.actor = req.query.actorId; }
  if (req.query.action) { if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.query.action)) return sendApiError(res, 400, "Invalid action"); filter.action = req.query.action; }
  try { const [items,total]=await Promise.all([AuditEvent.find(filter).populate("actor","firstname lastname email role").sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean(),AuditEvent.countDocuments(filter)]); return sendApiResponse(res,200,"Audit events retrieved",{items,pagination:{page,limit,total,pages:Math.ceil(total/limit)}}); }
  catch(error){ return handleApiError(res,error,"Failed to retrieve audit events"); }
};
module.exports={listAuditEvents};
