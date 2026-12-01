import * as Location from "expo-location";
import * as Battery from "expo-battery";

export type MorseStep = {
  torchOn: boolean;
  durationMs: number;
  letter: "S" | "O" | "PAUSE";
  symbolIndex: number;
  symbol: "." | "-" | "gap";
};

export const DOT_MS = 180;
export const DASH_MS = 540;
export const INTRA_GAP_MS = 180;
export const INTER_LETTER_GAP_MS = 540;
export const CYCLE_REST_MS = 1200;

/**
 * Generates a deterministic International Morse Code SOS (... --- ...) timeline.
 */
export function buildSosMorseTimeline(): MorseStep[] {
  const steps: MorseStep[] = [];

  const appendLetter = (letter: "S" | "O", pattern: ("." | "-")[], startIndex: number) => {
    pattern.forEach((sym, i) => {
      steps.push({
        torchOn: true,
        durationMs: sym === "." ? DOT_MS : DASH_MS,
        letter,
        symbolIndex: startIndex + i,
        symbol: sym,
      });
      const isLastInLetter = i === pattern.length - 1;
      steps.push({
        torchOn: false,
        durationMs: isLastInLetter ? INTER_LETTER_GAP_MS : INTRA_GAP_MS,
        letter,
        symbolIndex: startIndex + i,
        symbol: "gap",
      });
    });
  };

  // S (0, 1, 2)
  appendLetter("S", [".", ".", "."], 0);
  // O (3, 4, 5)
  appendLetter("O", ["-", "-", "-"], 3);
  // S (6, 7, 8)
  appendLetter("S", [".", ".", "."], 6);

  // Cycle rest pause before repeating
  steps.push({
    torchOn: false,
    durationMs: CYCLE_REST_MS,
    letter: "PAUSE",
    symbolIndex: -1,
    symbol: "gap",
  });

  return steps;
}

export const SOS_MORSE_TIMELINE: MorseStep[] = buildSosMorseTimeline();

export function getTotalSosCycleMs(timeline: MorseStep[] = SOS_MORSE_TIMELINE): number {
  return timeline.reduce((sum, step) => sum + step.durationMs, 0);
}

/**
 * Tactile SOS vibration cadence (... --- ...).
 * Pattern format: [wait, vibrate, wait, vibrate, ...]
 */
export const SOS_VIBRATION_PATTERN: number[] = [
  0,
  DOT_MS,
  INTRA_GAP_MS,
  DOT_MS,
  INTRA_GAP_MS,
  DOT_MS,
  INTER_LETTER_GAP_MS,
  DASH_MS,
  INTRA_GAP_MS,
  DASH_MS,
  INTRA_GAP_MS,
  DASH_MS,
  INTER_LETTER_GAP_MS,
  DOT_MS,
  INTRA_GAP_MS,
  DOT_MS,
  INTRA_GAP_MS,
  DOT_MS,
  CYCLE_REST_MS,
];

export type BeaconTelemetry = {
  latitude: number | null;
  longitude: number | null;
  batteryPercent: number | null;
};

/**
 * Captures current battery level and last-known/live GPS coordinates completely offline-safe.
 */
export async function captureBeaconTelemetry(): Promise<BeaconTelemetry> {
  let batteryPercent: number | null = null;
  try {
    const level = await Battery.getBatteryLevelAsync();
    if (typeof level === "number" && level >= 0) {
      batteryPercent = Math.round(level * 100);
    }
  } catch {
    // Battery API unsupported on some environments
  }

  let latitude: number | null = null;
  let longitude: number | null = null;
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    const granted =
      status === "granted" || (await Location.requestForegroundPermissionsAsync()).status === "granted";
    if (granted) {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      latitude = pos.coords.latitude;
      longitude = pos.coords.longitude;
    }
  } catch {
    // Fallback to cached last known fix if GPS satellite fix times out indoors/under rubble
    try {
      const last = await Location.getLastKnownPositionAsync();
      if (last) {
        latitude = last.coords.latitude;
        longitude = last.coords.longitude;
      }
    } catch {
      // No GPS available
    }
  }

  return {
    latitude,
    longitude,
    batteryPercent,
  };
}
