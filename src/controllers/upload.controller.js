const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const ApiError = require("../utils/ApiError");
const { sendApiResponse, handleApiError } = require("../utils/responseHandler");

const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));
const supported = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"], ["application/pdf", ".pdf"]]);
const uploadFile = async (req, res) => {
  const mime = String(req.headers["content-type"] || "").split(";")[0].toLowerCase();
  const extension = supported.get(mime);
  if (!extension) return res.status(415).json(new ApiError(415, "Upload must be JPEG, PNG, WebP, or PDF", []));
  const maxBytes = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024);
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > maxBytes) return res.status(413).json(new ApiError(413, "Upload exceeds the 10 MB limit", []));
  const filename = `${crypto.randomUUID()}${extension}`;
  const destination = path.join(uploadDir, filename);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 100 * 1024 * 1024) return res.status(500).json(new ApiError(500, "MAX_UPLOAD_BYTES must be from 1 byte to 100 MB", []));
  let bytes = 0;
  let header = Buffer.alloc(0);
  let signatureChecked = false;
  const matchesSignature = (data) => mime === "image/jpeg" ? data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
    : mime === "image/png" ? data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : mime === "image/webp" ? data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP"
    : data.toString("ascii", 0, 5) === "%PDF-";
  const limiter = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes) return callback(new ApiError(413, "Upload exceeds the configured size limit"));
      if (!signatureChecked) { header = Buffer.concat([header, chunk.subarray(0, Math.max(0, 12 - header.length))]); if (header.length >= 12 || bytes >= 12) { signatureChecked = true; if (!matchesSignature(header)) return callback(new ApiError(415, "File content does not match its declared media type")); } }
      callback(null, chunk);
    },
    flush(callback) { if (!signatureChecked && !matchesSignature(header)) return callback(new ApiError(415, "File content does not match its declared media type")); callback(); },
  });
  try {
    await fs.mkdir(uploadDir, { recursive: true, mode: 0o750 });
    await pipeline(req, limiter, require("node:fs").createWriteStream(destination, { flags: "wx", mode: 0o640 }));
    if (!bytes) { await fs.unlink(destination); throw new ApiError(400, "Uploaded file is empty"); }
    return sendApiResponse(res, 201, "File uploaded to this service", { filename, mimeType: mime, size: bytes, url: `/uploads/${filename}` });
  } catch (error) {
    await fs.unlink(destination).catch(() => {});
    return handleApiError(res, error, "File upload failed");
  }
};
module.exports = { uploadFile, uploadDir };
