import { sendError, sendSuccess } from "../utils/response.js";
import { uploadImageBuffer } from "../services/uploadService.js";

export const uploadSingleImage = async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return sendError(res, 400, "Please attach an image file under field name 'image'");
    }

    const folder =
      typeof req.query?.folder === "string"
        ? req.query.folder
        : typeof req.body?.folder === "string"
        ? req.body.folder
        : "emergencies";

    const uploaded = await uploadImageBuffer(req.file.buffer, folder);
    return sendSuccess(res, 201, "Image uploaded to Cloudinary", uploaded);
  } catch (err) {
    if (err?.statusCode === 503) {
      return sendError(res, 503, err.message, { code: err.code });
    }
    return next(err);
  }
};
