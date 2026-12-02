# ResQNet – Disaster Response & Emergency Network

ResQNet is an enterprise-grade, offline-first disaster response and emergency relief coordination platform. It unifies **Citizens**, **First-Responder Volunteers**, and **System Administrators** into a single React Native mobile application powered by an event-driven Node.js & Express backend, MongoDB Atlas (`2dsphere` geospatial indexing), Socket.IO, Cloudinary media CDN, Google Gemini AI Voice-to-SOS, and Expo SQLite offline resilience.

---

## 1. System Architecture

```text
                                +--------------------------------------------+
                                |            ResQNet Mobile App              |
                                |        (Expo SDK 57 / React Native)        |
                                |                                            |
                                |    [Citizen]    [Volunteer]     [Admin]    |
                                +----------------------+---------------------+
                                                       |
                    +----------------------------------+----------------------------------+
                    | (HTTPS REST / Axios + Multipart) |       (WebSockets / Socket.IO)   |
                    v                                  v                                  v
        +-------------------------------------------------------------------------------------+
        |                             Node.js + Express Backend                               |
        |                                                                                     |
        |  Routes -> Auth/Role/Zod Middleware -> Controllers -> Services & Real-Time Events   |
        +-------------------+-------------------------+---------------------------+-----------+
                            |                         |                           |
                            v                         v                           v
                 +--------------------+    +--------------------+    +------------------------+
                 |   MongoDB Atlas    |    |     Cloudinary     |    | Google Gemini 2.5 Flash|
                 | (GeoJSON 2dsphere) |    | (CDN Photo Hosting)|    |  (Voice-to-SOS Triage) |
                 +--------------------+    +--------------------+    +------------------------+
                            ^
                            | (SQLite Cache & Sync Queue on Reconnect)
                 +----------+---------+
                 | Expo SQLite Engine |
                 | (Emergencies + SMS)|
                 +--------------------+
```

### Role-Based Access Control (RBAC) in a Single App
ResQNet unifies all three operational roles inside a single application:
- **Citizen**: Instant SOS dispatch, AI Voice-to-SOS hands-free intake, Offline SMS fallback, Acoustic & Flashlight SOS Beacon, Trusted Circle auto-alerts, "I Am Safe" Check-In, Family Safety lookup, live responder ETA map, and Mission Chat.
- **Volunteer**: On-Duty / Off-Duty status toggle (with dispatch guard), nearby GeoJSON SOS radar, Smart Auto-Dispatch mission claiming, Live GPS Breadcrumbs + ETA streaming, Road Hazard pinning/clearing, and Mission Chat.
- **Admin**: System-wide oversight dashboard, emergency & hazard monitoring, volunteer verification, and user role/status management.

---

## 2. Core Features Implemented

- **🤖 AI Voice-to-SOS & Hands-Free Intake**:
  - Hold-to-Speak emergency recorder (`expo-audio`) + backend `POST /api/emergencies/voice-intake` powered by **Gemini 2.5 Flash** (or OpenAI Whisper) + deterministic offline NLP/Triage fallback.
  - Automatically extracts category, medical/hazard triage flags (`trapped`, `bleeding`, `breathing_difficulty`, `flooding`, `elderly`, `children`), urgency score (`0–100`), landmark hints, and supports 1-tap auto-dispatch.
- **🔦 Acoustic Rescue Beacon & Flashlight SOS Strobe**:
  - Offline hardware rescue mode (`mobile/app/rescue-beacon.tsx`) pulsing International Morse Code (**`... --- ...`**) via camera LED torch (`expo-camera`), high-penetration 3 kHz dual-tone acoustic siren (plays even in silent mode), tactile SOS vibration, OLED Blackout Battery-Saver mode, and 1-tap Offline SMS distress dispatch.
- **📶 Offline-First SQLite Engine & 1-Tap SMS Fallback**:
  - Local `expo-sqlite` caching (`cached_emergencies`, `offline_sync_queue`, `cached_trusted_contacts`) with automatic background sync on reconnect.
  - Compresses GPS coordinates, battery level (`expo-battery`), and incident notes into a pre-formatted SMS sent directly to cached Trusted Circle contacts via native SMS composer.
- **⚠️ Crowdsourced Road Hazards & Live Danger Radar**:
  - Interactive Leaflet WebView map (`location-map.tsx` + `EmergencyMapView.tsx`) supporting tap-to-pick hazard coordinates, tap-to-focus zooming, photo proof uploads, Socket.IO real-time hazard broadcasts (`hazard_reported`, `hazard_cleared`), and responder resolution tagging.
- **📍 Live GPS Breadcrumbs, ETA Tracking & Mission Chat**:
  - Continuous responder location streaming (`POST /api/emergencies/:id/location-ping`), polyline breadcrumb trails, Haversine ETA calculation, public tracking web links (`/api/emergencies/track/:id`), and real-time Mission Chat with 1-tap quick replies.
- **🛡️ "I Am Safe" Disaster Check-In, Trusted Circle & Family Lookup**:
  - 1-tap `SAFE` / `NEEDS ASSISTANCE` check-in alerting Trusted Circle contacts via Twilio SMS/WhatsApp, plus public phone-number safety lookup (`GET /api/users/public-safety-status`) with **Open in Google Maps**.
- **☁️ Cloudinary Media CDN**:
  - `POST /api/uploads/image` streaming multipart images (`multer` memory storage) directly to Cloudinary (`resqnet/emergencies`, `resqnet/hazards`, `resqnet/profiles`) for SOS scene photos, road hazard proof photos, and profile avatars across all 3 roles.

---

## 3. Technology Stack

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Mobile Runtime** | React Native + Expo SDK 57 | React 19.2.3, React Native 0.86.3, TypeScript |
| **Navigation & State** | Expo Router + Zustand | Typed file-based routing & SecureStore-backed session |
| **Hardware & Sensors** | Expo Location, Camera, Audio, Battery, Contacts, ImagePicker | Morse torch, siren audio, voice recording, GPS breadcrumbs |
| **Offline Storage** | Expo SQLite + AsyncStorage | Local contact/emergency cache & sync retry queue |
| **Network & Real-Time** | Axios + Socket.IO Client | Auto port discovery, JWT refresh interceptors, live events |
| **Backend Runtime** | Node.js + Express.js (ESM) | Modular MVC + Service architecture |
| **Cloud Database** | MongoDB Atlas (Mongoose) | `2dsphere` geospatial queries |
| **AI & Media** | Google Gemini 2.5 Flash + Cloudinary + Twilio | Audio triage, CDN photo optimization, SMS/WhatsApp alerts |
| **Security & Validation** | Helmet, CORS, BCrypt, JWT, Rate-Limit, Zod | Strict schema validation & role authorization |

---

## 4. Project Directory Structure

```text
ResQNet/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── cloudinary.js              # Runtime-safe Cloudinary SDK config
│   │   │   ├── database.js                # MongoDB Atlas connection & retry logic
│   │   │   ├── demoAccounts.js            # Preset demo user definitions
│   │   │   ├── dns.js                     # Atlas SRV resolver helper
│   │   │   └── socket.js                  # Socket.IO server & role room bindings
│   │   ├── controllers/
│   │   │   ├── adminController.js
│   │   │   ├── assignmentController.js
│   │   │   ├── authController.js
│   │   │   ├── chatController.js
│   │   │   ├── emergencyController.js
│   │   │   ├── hazardController.js
│   │   │   ├── trustedCircleController.js
│   │   │   ├── uploadController.js
│   │   │   ├── userController.js
│   │   │   └── volunteerController.js
│   │   ├── middleware/
│   │   │   ├── authMiddleware.js
│   │   │   ├── errorMiddleware.js
│   │   │   ├── roleMiddleware.js
│   │   │   └── validateMiddleware.js
│   │   ├── models/
│   │   │   ├── AssistanceAssignment.js
│   │   │   ├── ChatMessage.js
│   │   │   ├── EmergencyRequest.js
│   │   │   ├── Hazard.js
│   │   │   ├── IncidentReport.js
│   │   │   ├── Notification.js
│   │   │   ├── User.js
│   │   │   └── VolunteerProfile.js
│   │   ├── routes/
│   │   │   ├── adminRoutes.js
│   │   │   ├── assignmentRoutes.js
│   │   │   ├── authRoutes.js
│   │   │   ├── emergencyRoutes.js
│   │   │   ├── hazardRoutes.js
│   │   │   ├── uploadRoutes.js
│   │   │   ├── userRoutes.js
│   │   │   └── volunteerRoutes.js
│   │   ├── services/
│   │   │   ├── alertTrustedCircleService.js
│   │   │   ├── assignmentService.js
│   │   │   ├── emergencyService.js
│   │   │   ├── notificationService.js
│   │   │   ├── uploadService.js
│   │   │   └── voiceIntakeService.js
│   │   ├── utils/
│   │   │   ├── response.js
│   │   │   ├── seedAdmin.js
│   │   │   ├── seedDemoUsers.js
│   │   │   └── trackingTemplate.js
│   │   ├── validators/
│   │   │   ├── authValidators.js
│   │   │   └── emergencyValidators.js
│   │   ├── app.js
│   │   └── server.js
│   ├── .env.example
│   └── package.json
│
├── mobile/
│   ├── app/
│   │   ├── _layout.tsx                    # Root stack & auth bootstrap
│   │   ├── index.tsx                      # Role-based router entry
│   │   ├── location-map.tsx               # Live map, ETA breadcrumbs & Road Hazards layer
│   │   ├── rescue-beacon.tsx              # Offline Morse Torch & Acoustic Rescue Beacon
│   │   ├── (auth)/                        # Login & Register
│   │   ├── (citizen)/                     # Dashboard, Create SOS, Trusted Circle, Requests, Profile
│   │   ├── (volunteer)/                   # Dashboard, Nearby SOS, Assignments, Profile
│   │   ├── (admin)/                       # Dashboard, Emergencies, Users, Incidents, Profile
│   │   ├── chat/[id].tsx                  # Real-Time Mission Chat with Quick Replies
│   │   └── emergency/[id].tsx             # Live Incident Details, Photos & Beacon Launch
│   ├── assets/
│   │   ├── audio/sos_beacon.wav           # Offline 3 kHz rescue siren asset
│   │   └── images/                        # App icon, adaptive icons, splash artwork
│   ├── src/
│   │   ├── components/                    # EmergencyMapView, ProfileAvatarPicker, VoiceSosModal
│   │   ├── constants/
│   │   ├── database/                      # SQLite schema & offline sync queue
│   │   ├── services/                      # api, socket, upload, voiceSos, rescueBeacon, smsFallback, hazard, tracking
│   │   ├── store/                         # Zustand auth store
│   │   ├── types/
│   │   └── utils/
│   ├── app.json
│   ├── eas.json                           # EAS Android APK build profiles
│   ├── .env.example
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## 5. Setup & Execution Instructions

### Prerequisites
- Node.js (v18+ or v22 LTS) & npm (v10+)
- MongoDB Atlas URI
- Cloudinary account (for scene photos, hazard photos & avatars)
- Google AI Studio Gemini API Key (optional, for cloud audio transcription in Voice-to-SOS)
- Expo Go or EAS CLI (`npm install -g eas-cli`) for APK builds

### Backend Setup
1. Navigate to `backend` and install dependencies:
   ```powershell
   cd backend
   npm install
   ```
2. Copy `.env.example` to `.env` and configure:
   ```env
   PORT=5000
   NODE_ENV=development
   MONGODB_URI=mongodb+srv://<USER>:<PASSWORD>@<CLUSTER>.mongodb.net/ResQNet
   JWT_ACCESS_SECRET=your_32_byte_random_secret_here
   JWT_REFRESH_SECRET=your_another_32_byte_random_secret_here

   # Cloudinary Media CDN
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret

   # AI Voice-to-SOS Transcription
   GEMINI_API_KEY=your_gemini_api_key_here

   CLIENT_URL=*
   ```
3. Start the backend server:
   ```powershell
   npm run dev
   ```
4. Verify health at `http://localhost:5000/api/health`.

#### Demo Accounts (`npm run seed:demo`)
| Role | Email | Password |
| :--- | :--- | :--- |
| Citizen | `citizen@resqnet.org` | `Citizen123!` |
| Volunteer | `volunteer@resqnet.org` | `Volunteer123!` |
| Admin | `admin@resqnet.org` | `Admin@ResQNet2026` |

### Mobile Setup & APK Build
1. Navigate to `mobile` and install dependencies:
   ```powershell
   cd mobile
   npm install
   ```
2. Configure `mobile/.env` for local development (or set your deployed Render URL):
   ```env
   EXPO_PUBLIC_API_URL=http://localhost:5000/api
   EXPO_PUBLIC_SOCKET_URL=http://localhost:5000
   ```
3. Run locally with Expo:
   ```powershell
   npm start
   ```
4. Build a standalone Android `.apk` with EAS (`mobile/eas.json` is pre-configured):
   ```powershell
   eas build -p android --profile preview
   ```

---

## 6. Feature Roadmap Progression

- [x] **Phase 1: Architecture & Foundation** (Express + MongoDB Atlas `2dsphere` + Expo SDK 57 + Offline SQLite Queue)
- [x] **Phase 2: Auth, RBAC & Profile Management** (JWT refresh rotation, Volunteer skills/duty toggle, Cloudinary Avatar upload)
- [x] **Phase 3: Emergency Request, Triage & Offline Fallback** (Smart Triage, AI Voice-to-SOS, 1-Tap Offline SMS Fallback, Cloudinary Scene Photos, Acoustic & Morse Rescue Beacon)
- [x] **Phase 4: Volunteer Operations & Real-Time Maps** (On/Off-Duty Toggle, Nearby SOS Radar, Live GPS Breadcrumbs & ETA, Crowdsourced Road Hazards Map, Mission Chat)
- [x] **Phase 5: Community Check-In, Admin Oversight & Deployment** ("I Am Safe" Check-In, Public Family Lookup + Google Maps link, Admin verification/analytics, Render & EAS APK builds)
