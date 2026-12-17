const { sendApiError, sendApiResponse, handleApiError } = require("../utils/responseHandler");
const reportService = require("../services/report.service");
const overview = async (req, res) => {
  const parse = (value, end = false) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
  };
  const from = parse(req.query.from);
  const to = parse(req.query.to, true);
  if (from === null || to === null || (from && to && from > to)) return sendApiError(res, 400, "from and to must be valid YYYY-MM-DD dates and from must not follow to");
  try { return sendApiResponse(res, 200, "Operations overview retrieved", await reportService.getOverview({ from, to })); }
  catch (error) { return handleApiError(res, error, "Failed to retrieve operations overview"); }
};
module.exports = { overview };
