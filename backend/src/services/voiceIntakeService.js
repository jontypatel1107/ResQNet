const ALLOWED_CATEGORIES = ["medical", "rescue", "food", "water", "transportation", "other"];
const ALLOWED_PRIORITIES = ["critical", "high", "medium", "normal"];

const CATEGORY_KEYWORDS = {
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
  food: ["food", "hungry", "starving", "ration", "baby formula", "milk", "hungry"],
  transportation: ["transport", "vehicle", "stranded", "car broke", "wheelchair", "bus", "lift"],
};

const TRIAGE_FLAG_RULES = [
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

export const extractLocationHint = (text) => {
  if (!text || typeof text !== "string") return "";
  const match = text.match(
    /\b(?:near|at|opposite|behind|beside|on|in front of)\s+([A-Za-z0-9][A-Za-z0-9\s,'-]{2,45}?)(?=[,.]|(?:\s+(?:and|with|my|we|water|the|is|are|need|please|someone|there|help)\b)|$)/i
  );
  return match && match[1] ? match[1].trim() : "";
};

export const analyzeEmergencyTranscript = (rawTranscript) => {
  const transcript = String(rawTranscript || "").trim();
  if (!transcript) {
    throw new Error("Transcript text is required for emergency analysis");
  }

  const lower = transcript.toLowerCase();

  // 1. Score category matches
  const catScores = {
    medical: 0,
    rescue: 0,
    water: 0,
    food: 0,
    transportation: 0,
    other: 0,
  };

  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of words) {
      if (lower.includes(kw)) {
        catScores[cat] += kw.includes(" ") ? 2 : 1;
      }
    }
  }

  let bestCategory = "other";
  let bestCatScore = 0;
  for (const cat of ["rescue", "medical", "water", "food", "transportation"]) {
    if (catScores[cat] > bestCatScore) {
      bestCatScore = catScores[cat];
      bestCategory = cat;
    }
  }

  // 2. Evaluate Smart Triage flags and score
  const triageFlags = [];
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
    ["trapped", "unconscious", "breathing_difficulty", "bleeding", "chest_pain", "structural_collapse", "fire"].includes(f)
  );

  let priority = "medium";
  if (hasCriticalFlag || triageScore >= 70) {
    priority = "critical";
  } else if (triageScore >= 45 || triageFlags.length >= 2) {
    priority = "high";
  } else if (triageScore < 20) {
    priority = "normal";
  }

  // 3. Extract location hint
  const locationHint = extractLocationHint(transcript);

  // 4. Generate crisp emergency title (max 90 chars)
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

  // 5. Build structured description
  const flagSummary =
    triageFlags.length > 0
      ? `\n[AI Triage Flags: ${triageFlags.map((f) => f.replace(/_/g, " ")).join(", ")} | Urgency Score: ${triageScore}/100]`
      : `\n[Voice Intake Urgency Score: ${triageScore}/100]`;

  const description = `Voice Report: "${transcript}"${flagSummary}`.slice(0, 950);

  return {
    transcript,
    title,
    description,
    category: ALLOWED_CATEGORIES.includes(bestCategory) ? bestCategory : "other",
    priority: ALLOWED_PRIORITIES.includes(priority) ? priority : "medium",
    triageScore,
    triageFlags,
    locationHint,
    provider: "resqnet-nlp-triage",
  };
};

/**
 * Transcribes raw audio buffer using Gemini Multimodal API or OpenAI Whisper if configured,
 * then refines triage fields with deterministic guards.
 */
export const transcribeAndExtractFromAudio = async (audioBuffer, mimeType = "audio/m4a") => {
  if (!audioBuffer || !Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    throw new Error("Empty audio recording uploaded");
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (geminiKey) {
    const base64Audio = audioBuffer.toString("base64");
    const safeMime = mimeType && mimeType.startsWith("audio/") ? mimeType : "audio/mp4";

    const prompt = [
      "You are an emergency disaster dispatch triage assistant.",
      "Listen carefully to this victim's voice recording and return ONLY valid JSON with these exact keys:",
      '{ "transcript": string, "title": string, "category": "medical"|"rescue"|"food"|"water"|"transportation"|"other", "priority": "critical"|"high"|"medium"|"normal", "locationHint": string }',
      "Preserve exact details of trapped people, injuries, medical issues, water levels, and landmarks.",
    ].join(" ");

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: safeMime, data: base64Audio } },
              ],
            },
          ],
          generationConfig: {
            response_mime_type: "application/json",
            temperature: 0.1,
          },
        }),
      }
    );

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini audio transcription failed (${resp.status}): ${errText}`);
    }

    const json = await resp.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    let parsed = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { transcript: rawText };
    }

    const transcriptText = String(parsed.transcript || "").trim();
    if (!transcriptText) {
      throw new Error("Could not detect clear speech in recording. Please speak closer to the mic.");
    }

    const nlpResult = analyzeEmergencyTranscript(transcriptText);
    return {
      ...nlpResult,
      title: parsed.title ? String(parsed.title).slice(0, 90) : nlpResult.title,
      category: ALLOWED_CATEGORIES.includes(parsed.category) ? parsed.category : nlpResult.category,
      priority: ALLOWED_PRIORITIES.includes(parsed.priority) ? parsed.priority : nlpResult.priority,
      locationHint: parsed.locationHint ? String(parsed.locationHint).trim() : nlpResult.locationHint,
      provider: "gemini-2.5-flash",
    };
  }

  if (openaiKey) {
    const formData = new FormData();
    const ext = mimeType?.includes("wav") ? "wav" : mimeType?.includes("webm") ? "webm" : "m4a";
    formData.append("file", new Blob([audioBuffer], { type: mimeType || "audio/m4a" }), `sos.${ext}`);
    formData.append("model", "whisper-1");

    const resp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}` },
      body: formData,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Whisper transcription failed (${resp.status}): ${errText}`);
    }

    const data = await resp.json();
    const transcriptText = String(data?.text || "").trim();
    if (!transcriptText) {
      throw new Error("No speech detected in audio recording.");
    }

    const nlpResult = analyzeEmergencyTranscript(transcriptText);
    return {
      ...nlpResult,
      provider: "openai-whisper",
    };
  }

  const err = new Error(
    "Audio file transcription requires GEMINI_API_KEY or OPENAI_API_KEY on the backend. Use Voice Dictation mode on your keyboard or configure an API key."
  );
  err.statusCode = 503;
  err.code = "AI_KEY_MISSING";
  throw err;
};
