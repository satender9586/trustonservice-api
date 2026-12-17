const mongoose = require("mongoose");
const AuditEventSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
  actorRole: { type: String, enum: ["admin", "manager", "employee", "customer"], default: null },
  action: { type: String, required: true, maxlength: 20 },
  route: { type: String, required: true, maxlength: 300 },
  entityId: { type: String, maxlength: 100 },
  statusCode: { type: Number, required: true },
  ip: { type: String, maxlength: 80 },
}, { timestamps: true });
AuditEventSchema.index({ createdAt: -1 });
module.exports = mongoose.models.AuditEvent || mongoose.model("AuditEvent", AuditEventSchema);
