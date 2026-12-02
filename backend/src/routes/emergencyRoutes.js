import express from "express";
import multer from "multer";
import {
  createEmergency,
  getMyEmergencies,
  getEmergencyById,
  getPublicEmergencyTrack,
  cancelEmergency,
  pingEmergencyLocation,
  voiceIntakeEmergency,
} from "../controllers/emergencyController.js";
import {
  getEmergencyMessages,
  sendEmergencyMessage,
} from "../controllers/chatController.js";
import { authenticate } from "../middleware/authMiddleware.js";
import { validate } from "../middleware/validateMiddleware.js";
import { createEmergencySchema } from "../validators/emergencyValidators.js";

const uploadAudio = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = express.Router();

// Public live tracking endpoint (for trusted contacts opening SMS/WhatsApp alert link)
router.get("/track/:id", getPublicEmergencyTrack);

// Authenticated endpoints below
router.use(authenticate);

router.post("/voice-intake", uploadAudio.single("audio"), voiceIntakeEmergency);
router.post("/", validate(createEmergencySchema), createEmergency);
router.get("/my", getMyEmergencies);
router.get("/:id", getEmergencyById);
router.post("/:id/location-ping", pingEmergencyLocation);
router.patch("/:id/cancel", cancelEmergency);

// Mission Chat endpoints
router.get("/:id/messages", getEmergencyMessages);
router.post("/:id/messages", sendEmergencyMessage);

export default router;
