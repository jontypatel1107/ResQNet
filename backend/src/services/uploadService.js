import cloudinary, { configureCloudinary } from "../config/cloudinary.js";

const ALLOWED_FOLDERS = new Set(["emergencies", "hazards", "profiles"]);

const PLACEHOLDER_VALUES = new Set([
  "",
  "placeholder_cloud_name",
  "placeholder_api_key",
  "placeholder_api_secret",
  "your_cloud_name",
  "your_api_key",
  "your_api_secret",
]);

export function isCloudinaryConfigured() {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();

  return (
    !PLACEHOLDER_VALUES.has(cloudName) &&
    !PLACEHOLDER_VALUES.has(apiKey) &&
    !PLACEHOLDER_VALUES.has(apiSecret)
  );
}

/**
 * Streams an image buffer directly to Cloudinary with automatic resizing and format compression.
 */
export async function uploadImageBuffer(buffer, folder = "emergencies") {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Empty image file provided");
  }

  if (!isCloudinaryConfigured()) {
    const err = new Error(
      "Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured on the server."
    );
    err.statusCode = 503;
    err.code = "CLOUDINARY_NOT_CONFIGURED";
    throw err;
  }

  const safeFolder = ALLOWED_FOLDERS.has(folder) ? folder : "emergencies";
  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `resqnet/${safeFolder}`,
        resource_type: "image",
        transformation: [
          { width: 1280, height: 1280, crop: "limit" },
          { quality: "auto", fetch_format: "auto" },
        ],
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }
        if (!result?.secure_url) {
          reject(new Error("Cloudinary upload did not return a secure URL"));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        });
      }
    );

    stream.end(buffer);
  });
}

export async function deleteCloudinaryImage(publicId) {
  if (!publicId || !isCloudinaryConfigured()) return null;
  configureCloudinary();
  return cloudinary.uploader.destroy(publicId, { resource_type: "image" });
}
