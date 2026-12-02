import express from "express";
import multer from "multer";
import { authenticate } from "../middleware/authMiddleware.js";
import { uploadSingleImage } from "../controllers/uploadController.js";

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith("image/")) {
      cb(new Error("Only image uploads (JPG, PNG, WEBP, HEIC) are allowed"));
      return;
    }
    cb(null, true);
  },
});

router.use(authenticate);
router.post("/image", upload.single("image"), uploadSingleImage);

export default router;
