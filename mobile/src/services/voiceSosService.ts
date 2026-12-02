import { Platform } from "react-native";
import { api } from "./api";
import { isOnline } from "./connectivity";

export type VoiceCategory =
  | "medical"
  | "rescue"
  | "food"
  | "water"
  | "transportation"
  | "other";

export type VoicePriority = "critical" | "high" | "medium" | "normal";

export interface VoiceSosExtraction {
  transcript: string;
  title: string;
  description: string;
  category: VoiceCategory;
  priority: VoicePriority;
  triageScore: number;
  triageFlags: string[];
  locationHint: string;
  provider: string;
}

export interface VoiceAudioUploadResult {
  ok: boolean;
  extraction?: VoiceSosExtraction;
  needsDictationFallback?: boolean;
  message?: string;
}

const CATEGORY_KEYWORDS: Record<Exclude<VoiceCategory, "other">, string[]> = {
  medical: [
    "bleed",
    "bleeding",
    "blood",
    "asthma",
    "breath",
    "breathing",
    "heart",
    "chest pain",
    "stroke",
    "unconscious",
    "fainted",
    "fracture",
    "broken",
    "burn",
    "injured",
    "injury",
    "ambulance",
    "doctor",
    "medical",
    "medicine",
    "insulin",
    "pregnant",
    "seizure",
    "wound",
    "pain",
    "sick",
  ],
  rescue: [
    "trap",
    "trapped",
    "stuck",
    "collapse",
    "collapsed",
    "roof",
    "rubble",
    "debris",
    "flood",
    "flooded",
    "flooding",
    "rising water",
    "drowning",
    "fire",
    "smoke",
    "earthquake",
    "landslide",
    "electrocuted",
    "power line",
    "rescue",
    "evacuate",
    "evacuation",
    "underwater",
    "locked",
  ],
  water: ["drinking water", "clean water", "thirsty", "dehydrated", "water supply", "no water"],
  food: ["food", "hungry", "starving", "ration", "baby formula", "milk"],
  transportation: ["transport", "vehicle", "stranded", "car broke", "wheelchair", "bus", "lift"],
};

const TRIAGE_FLAG_RULES: { flag: string; weight: number; pattern: RegExp }[] = [
  { flag: "trapped", weight: 38, pattern: /\b(trap|trapped|stuck|under debris|under rubble|pinned|cant get out|can't get out)\b/i },
  { flag: "unconscious", weight: 40, pattern: /\b(unconscious|not waking|passed out|fainted|unresponsive)\b/i },
  { flag: "breathing_difficulty", weight: 36, pattern: /\b(asthma|can'?t breathe|cant breathe|breathing|choking|suffocating)\b/i },
  { flag: "bleeding", weight: 34, pattern: /\b(bleed|bleeding|hemorrhage|blood loss|deep cut)\b/i },
  { flag: "chest_pain", weight: 35, pattern: /\b(chest pain|heart attack|cardiac)\b/i },
  { flag: "structural_collapse", weight: 35, pattern: /\b(roof collapsed|building collapsed|wall collapsed|collapsed|caved in|rubble)\b/i },
  { flag: "fire", weight: 36, pattern: /\b(fire|flames|burning|smoke|gas leak|explosion)\b/i },
  { flag: "flooding", weight: 28, pattern: /\b(water is rising|flood|flooded|flooding|submerged|waist deep|chest deep)\b/i },
  { flag: "injured", weight: 24, pattern: /\b(injured|injury|hurt|fracture|broken|burn|wound)\b/i },
  { flag: "elderly", weight: 16, pattern: /\b(elderly|old|grandmother|grandfather|grandma|grandpa|senior|mother|father|mom|dad)\b/i },
  { flag: "children", weight: 16, pattern: /\b(child|children|baby|infant|toddler|kid|kids|son|daughter)\b/i },
];

export const VOICE_SAMPLE_PHRASES: string[] = [
  "My roof collapsed near SG Highway, water is rising, my elderly mother has asthma",
  "Severe car crash near Railway Underpass, passenger bleeding and trapped inside",
  "Stranded on rooftop due to heavy flood with two young children, need boat evacuation",
];

export function extractLocationHint(text: string): string {
  if (!text) return "";
  const match = text.match(
    /\b(?:near|at|opposite|behind|beside|on|in front of)\s+([A-Za-z0-9][A-Za-z0-9\s,'-]{2,45}?)(?=[,.]|(?:\s+(?:and|with|my|we|water|the|is|are|need|please|someone|there|help)\b)|$)/i
  );
  return match && match[1] ? match[1].trim() : "";
}

/**
 * Zero-network deterministic Voice-to-SOS transcript parser & Smart Triage scorer.
 */
export function analyzeEmergencyTranscriptOffline(rawTranscript: string): VoiceSosExtraction {
  const transcript = String(rawTranscript || "").trim();
  const lower = transcript.toLowerCase();

  const catScores: Record<Exclude<VoiceCategory, "other">, number> = {
    medical: 0,
    rescue: 0,
    water: 0,
    food: 0,
    transportation: 0,
  };

  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS) as [
    Exclude<VoiceCategory, "other">,
    string[]
  ][]) {
    for (const kw of words) {
      if (lower.includes(kw)) {
        catScores[cat] += kw.includes(" ") ? 2 : 1;
      }
    }
  }

  let bestCategory: VoiceCategory = "other";
  let bestScore = 0;
  for (const cat of ["rescue", "medical", "water", "food", "transportation"] as const) {
    if (catScores[cat] > bestScore) {
      bestScore = catScores[cat];
      bestCategory = cat;
    }
  }

  const triageFlags: string[] = [];
  let triageScore = 15;
  for (const rule of TRIAGE_FLAG_RULES) {
    if (rule.pattern.test(transcript)) {
      triageFlags.push(rule.flag);
      triageScore += rule.weight;
    }
  }

  if (/\b(urgent|immediately|dying|critical|emergency|sos|help me)\b/i.test(transcript)) {
    triageScore += 15;
  }

  triageScore = Math.min(100, triageScore);

  const hasCriticalFlag = triageFlags.some((f) =>
    [
      "trapped",
      "unconscious",
      "breathing_difficulty",
      "bleeding",
      "chest_pain",
      "structural_collapse",
      "fire",
    ].includes(f)
  );

  let priority: VoicePriority = "medium";
  if (hasCriticalFlag || triageScore >= 70) {
    priority = "critical";
  } else if (triageScore >= 45 || triageFlags.length >= 2) {
    priority = "high";
  } else if (triageScore < 20) {
    priority = "normal";
  }

  const locationHint = extractLocationHint(transcript);

  const flagTitles = triageFlags
    .slice(0, 2)
    .map((f) => f.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()));

  const catPrefix = bestCategory.charAt(0).toUpperCase() + bestCategory.slice(1);
  let title =
    flagTitles.length > 0
      ? `${catPrefix} SOS: ${flagTitles.join(" & ")}`
      : `${catPrefix} Emergency (Voice SOS)`;

  if (locationHint && title.length + locationHint.length + 6 <= 90) {
    title = `${title} @ ${locationHint}`;
  }
  title = title.slice(0, 90);

  const flagSummary =
    triageFlags.length > 0
      ? `\n[AI Triage Flags: ${triageFlags.map((f) => f.replace(/_/g, " ")).join(", ")} | Urgency Score: ${triageScore}/100]`
      : `\n[Voice Intake Urgency Score: ${triageScore}/100]`;

  const description = `Voice Report: "${transcript}"${flagSummary}`.slice(0, 950);

  return {
    transcript,
    title,
    description,
    category: bestCategory,
    priority,
    triageScore,
    triageFlags,
    locationHint,
    provider: "offline-nlp-triage",
  };
}

/**
 * Sends a recorded audio file to backend Gemini/Whisper voice-intake endpoint.
 * Gracefully signals fallback to voice dictation if offline or server AI key is unconfigured.
 */
export async function processVoiceAudioSos(audioUri: string): Promise<VoiceAudioUploadResult> {
  const online = await isOnline();
  if (!online) {
    return {
      ok: false,
      needsDictationFallback: true,
      message: "Device is offline. Use your keyboard's Voice Mic below for instant offline extraction.",
    };
  }

  try {
    const formData = new FormData();
    const ext = Platform.OS === "web" ? "webm" : "m4a";
    const mime = Platform.OS === "web" ? "audio/webm" : "audio/m4a";

    // React Native FormData accepts { uri, name, type }
    formData.append("audio", {
      uri: audioUri,
      name: `sos_recording.${ext}`,
      type: mime,
    } as unknown as Blob);

    const res = await api.post("/emergencies/voice-intake", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 25000,
    });

    if (res.data?.success && res.data?.data) {
      return { ok: true, extraction: res.data.data };
    }

    return {
      ok: false,
      needsDictationFallback: true,
      message: res.data?.message || "Could not process audio recording.",
    };
  } catch (err: unknown) {
    const anyErr = err as { response?: { status?: number; data?: { message?: string; errors?: { code?: string } } } };
    const status = anyErr?.response?.status;
    const code = anyErr?.response?.data?.errors?.code;

    if (status === 503 || status === 404 || code === "AI_KEY_MISSING") {
      return {
        ok: false,
        needsDictationFallback: true,
        message:
          anyErr?.response?.data?.message ||
          "Cloud audio transcription is unavailable. Speak using your keyboard mic or pick a voice phrase below.",
      };
    }

    return {
      ok: false,
      needsDictationFallback: true,
      message:
        anyErr?.response?.data?.message ||
        "Network error uploading audio. You can use offline voice dictation below.",
    };
  }
}

/**
 * Analyzes spoken/dictated transcript via backend when available, falling back seamlessly offline.
 */
export async function processVoiceTranscriptSos(transcript: string): Promise<VoiceSosExtraction> {
  const clean = transcript.trim();
  const offlineFallback = analyzeEmergencyTranscriptOffline(clean);

  try {
    const online = await isOnline();
    if (!online) return offlineFallback;

    const res = await api.post("/emergencies/voice-intake", { transcript: clean }, { timeout: 6000 });
    if (res.data?.success && res.data?.data) {
      return res.data.data;
    }
  } catch {
    // Seamless offline / undeployed-route fallback
  }

  return offlineFallback;
}
