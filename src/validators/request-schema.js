const { sendApiError } = require("../utils/responseHandler");
const validateRequest = (schema) => (req, res, next) => {
  const errors = [];
  for (const [location, fields] of Object.entries(schema)) {
    const value = req[location];
    if (!value || typeof value !== "object" || Array.isArray(value)) { errors.push(`${location} must be an object`); continue; }
    for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) errors.push(`${location}.${key} is not allowed`);
    for (const [key, rule] of Object.entries(fields)) {
      const field = value[key];
      if (field === undefined || field === null) { if (rule.required) errors.push(`${location}.${key} is required`); continue; }
      if (rule.type === "string" && (typeof field !== "string" || (rule.min !== undefined && field.trim().length < rule.min) || (rule.max !== undefined && field.trim().length > rule.max))) errors.push(`${location}.${key} must be text${rule.min ? ` with at least ${rule.min} characters` : ""}${rule.max ? ` and at most ${rule.max} characters` : ""}`);
      if (rule.type === "number" && (typeof field !== "number" || !Number.isFinite(field) || (rule.min !== undefined && field < rule.min) || (rule.max !== undefined && field > rule.max))) errors.push(`${location}.${key} must be a valid number`);
      if (rule.type === "boolean" && typeof field !== "boolean") errors.push(`${location}.${key} must be a boolean`);
    }
  }
  if (errors.length) return sendApiError(res, 400, "Request validation failed", errors);
  return next();
};
module.exports = { validateRequest };
