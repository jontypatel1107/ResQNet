import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { getCachedTrustedContacts } from "../src/database/sqlite";
import { dispatchSmsSos } from "../src/services/smsFallbackService";
import {
  BeaconTelemetry,
  SOS_MORSE_TIMELINE,
  SOS_VIBRATION_PATTERN,
  captureBeaconTelemetry,
} from "../src/services/rescueBeaconService";
import { useAuthStore } from "../src/store/authStore";
import { Colors } from "../src/constants/colors";

const SIREN_ASSET = require("../assets/audio/sos_beacon.wav");

const MORSE_VISUAL_SYMBOLS: { char: "." | "-"; letter: "S" | "O" }[] = [
  { char: ".", letter: "S" },
  { char: ".", letter: "S" },
  { char: ".", letter: "S" },
  { char: "-", letter: "O" },
  { char: "-", letter: "O" },
  { char: "-", letter: "O" },
  { char: ".", letter: "S" },
  { char: ".", letter: "S" },
  { char: ".", letter: "S" },
];

export default function RescueBeaconScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ emergencyId?: string; title?: string }>();
  const { user } = useAuthStore();

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const audioPlayerRef = useRef<AudioPlayer | null>(null);

  const [isBeaconActive, setIsBeaconActive] = useState(false);
  const [torchLit, setTorchLit] = useState(false);
  const [activeSymbolIndex, setActiveSymbolIndex] = useState(-1);

  // Channel Controls
  const [enableFlashlight, setEnableFlashlight] = useState(true);
  const [enableSiren, setEnableSiren] = useState(true);
  const [enableVibration, setEnableVibration] = useState(true);
  const [enableScreenStrobe, setEnableScreenStrobe] = useState(false);
  const [blackoutMode, setBlackoutMode] = useState(false);

  // Device Telemetry
  const [telemetry, setTelemetry] = useState<BeaconTelemetry>({
    latitude: null,
    longitude: null,
    batteryPercent: null,
  });
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [sendingSms, setSendingSms] = useState(false);
  const [torchNotice, setTorchNotice] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepIdxRef = useRef(0);
  const activeRef = useRef(false);

  const refreshTelemetry = useCallback(async () => {
    setLoadingTelemetry(true);
    try {
      const next = await captureBeaconTelemetry();
      setTelemetry(next);
      return next;
    } finally {
      setLoadingTelemetry(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    captureBeaconTelemetry()
      .then((next) => {
        if (!cancelled) {
          setTelemetry(next);
          setLoadingTelemetry(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingTelemetry(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopHardwareTimersAndAudio = useCallback(() => {
    activeRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (Platform.OS !== "web") {
      try {
        Vibration.cancel();
      } catch {
        // Ignore on unsupported platforms
      }
    }

    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.pause();
        void audioPlayerRef.current.seekTo(0);
      } catch {
        // Ignore if player already released
      }
    }
  }, []);

  const stopBeacon = useCallback(() => {
    stopHardwareTimersAndAudio();
    setIsBeaconActive(false);
    setTorchLit(false);
    setActiveSymbolIndex(-1);
    setBlackoutMode(false);
  }, [stopHardwareTimersAndAudio]);

  // Ensure all hardware signals shut down cleanly when leaving screen
  useEffect(() => {
    return () => {
      stopHardwareTimersAndAudio();
      if (audioPlayerRef.current) {
        try {
          audioPlayerRef.current.remove();
        } catch {}
        audioPlayerRef.current = null;
      }
    };
  }, [stopHardwareTimersAndAudio]);

  // Synchronize Morse SOS visual & torch loop while active
  useEffect(() => {
    if (!isBeaconActive) {
      stopHardwareTimersAndAudio();
      return;
    }

    activeRef.current = true;
    stepIdxRef.current = 0;

    const runStep = () => {
      if (!activeRef.current) return;
      const step = SOS_MORSE_TIMELINE[stepIdxRef.current];
      setTorchLit(step.torchOn);
      setActiveSymbolIndex(step.torchOn ? step.symbolIndex : -1);

      stepIdxRef.current = (stepIdxRef.current + 1) % SOS_MORSE_TIMELINE.length;
      timerRef.current = setTimeout(runStep, step.durationMs);
    };

    timerRef.current = setTimeout(runStep, 0);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isBeaconActive, stopHardwareTimersAndAudio]);

  // Synchronize Siren playback dynamically with toggle while active
  useEffect(() => {
    if (!isBeaconActive || !enableSiren) {
      if (audioPlayerRef.current) {
        try {
          audioPlayerRef.current.pause();
        } catch {}
      }
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: "doNotMix",
        });
        if (cancelled) return;
        if (!audioPlayerRef.current) {
          const player = createAudioPlayer(SIREN_ASSET);
          player.loop = true;
          player.volume = 1.0;
          audioPlayerRef.current = player;
        }
        audioPlayerRef.current.play();
      } catch (err) {
        console.warn("[RescueBeacon] Audio siren failed:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isBeaconActive, enableSiren]);

  // Synchronize Vibration dynamically with toggle while active
  useEffect(() => {
    if (Platform.OS === "web") return;
    if (!isBeaconActive || !enableVibration) {
      try {
        Vibration.cancel();
      } catch {}
      return;
    }

    try {
      Vibration.vibrate(SOS_VIBRATION_PATTERN, true);
    } catch {}
  }, [isBeaconActive, enableVibration]);

  const handleToggleBeacon = async () => {
    if (isBeaconActive) {
      stopBeacon();
      return;
    }

    setTorchNotice(null);

    if (Platform.OS !== "web" && enableFlashlight) {
      let granted = cameraPermission?.granted ?? false;
      if (!granted) {
        try {
          const res = await requestCameraPermission();
          granted = res.granted;
        } catch {
          granted = false;
        }
      }
      if (!granted) {
        setTorchNotice(
          "Camera permission denied — siren and screen strobe remain active. Grant Camera access to pulse hardware flashlight."
        );
      }
    } else if (Platform.OS === "web" && enableFlashlight) {
      setTorchNotice("Hardware camera torch is only available on mobile devices; using visual strobe + siren.");
    }

    setIsBeaconActive(true);
    void refreshTelemetry();
  };

  const handleDispatchOfflineSms = async () => {
    try {
      setSendingSms(true);
      const current = await refreshTelemetry();
      let contacts = await getCachedTrustedContacts();
      if (contacts.length === 0 && user?.trustedContacts) {
        contacts = user.trustedContacts;
      }

      const recipients = contacts.filter((c) => c.notifyOnSOS !== false).map((c) => c.phone);
      const result = await dispatchSmsSos({
        title: params.title || "TRAPPED / ACOUSTIC BEACON ACTIVE",
        description:
          "Rescue Beacon activated (SOS flashlight & siren running). Please send immediate rescue.",
        category: "rescue",
        priority: "critical",
        latitude: current.latitude,
        longitude: current.longitude,
        senderName: user?.name || "Citizen",
        recipients,
        batteryLevel: current.batteryPercent,
      });

      if (!result.success) {
        Alert.alert("SMS Unavailable", result.error || "Could not open SMS composer on this device.");
      }
    } finally {
      setSendingSms(false);
    }
  };

  const canMountCameraTorch =
    Platform.OS !== "web" && Boolean(cameraPermission?.granted) && isBeaconActive && enableFlashlight;

  const showScreenFlash = isBeaconActive && enableScreenStrobe && torchLit;

  return (
    <View style={[styles.root, showScreenFlash && styles.screenFlashRoot]}>
      {/* Hidden 1x1 CameraView strictly to drive hardware LED flashlight torch */}
      {canMountCameraTorch ? (
        <View style={styles.hiddenTorchHost} pointerEvents="none">
          <CameraView
            style={styles.hiddenTorchView}
            facing="back"
            enableTorch={torchLit}
            active={isBeaconActive}
          />
        </View>
      ) : null}

      {/* Top Navigation Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            stopBeacon();
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/(citizen)/dashboard");
            }
          }}
        >
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Acoustic & Torch Beacon</Text>
        <View style={[styles.statusBadge, isBeaconActive && styles.statusBadgeLive]}>
          <Text style={styles.statusBadgeText}>{isBeaconActive ? "LIVE" : "STANDBY"}</Text>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Info / Warning Banner */}
        <View style={styles.heroCard}>
          <Text style={styles.heroBadge}>OFFLINE RESCUE SIGNAL · MORSE SOS</Text>
          <Text style={styles.heroTitle}>Trapped / Zero-Visibility Beacon</Text>
          <Text style={styles.heroDesc}>
            Pulses International Morse Code (<Text style={styles.monoBold}>... --- ...</Text>) via camera LED flashlight, piercing dual-tone acoustic siren, and vibration so rescuers can locate you under rubble or in blackouts.
          </Text>
        </View>

        {/* Live SOS Morse Pulse Visualizer */}
        <View style={[styles.morseCard, isBeaconActive && torchLit && styles.morseCardLit]}>
          <Text style={styles.morseLabel}>
            {isBeaconActive
              ? torchLit
                ? "⚡ TRANSMITTING SOS PULSE"
                : "⏳ MORSE INTERVAL"
              : "READY TO BROADCAST (... --- ...)"}
          </Text>

          <View style={styles.morseRow}>
            {MORSE_VISUAL_SYMBOLS.map((item, idx) => {
              const isLit = isBeaconActive && activeSymbolIndex === idx;
              return (
                <View
                  key={`${item.letter}-${idx}`}
                  style={[
                    item.char === "." ? styles.morseDot : styles.morseDash,
                    isLit && styles.morseSymbolLit,
                    idx === 2 || idx === 5 ? styles.morseLetterGap : null,
                  ]}
                />
              );
            })}
          </View>
          <Text style={styles.morseLetters}>S (• • •)   O (— — —)   S (• • •)</Text>
        </View>

        {torchNotice ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>ℹ️ {torchNotice}</Text>
          </View>
        ) : null}

        {/* Master Activate / Stop Button */}
        <TouchableOpacity
          style={[styles.masterBtn, isBeaconActive ? styles.masterBtnStop : styles.masterBtnStart]}
          onPress={handleToggleBeacon}
          activeOpacity={0.85}
        >
          <Text style={styles.masterBtnIcon}>{isBeaconActive ? "⏹️" : "🔦"}</Text>
          <View>
            <Text style={styles.masterBtnText}>
              {isBeaconActive ? "STOP RESCUE BEACON" : "ACTIVATE SOS BEACON"}
            </Text>
            <Text style={styles.masterBtnSub}>
              {isBeaconActive
                ? "Tap to silence siren & stop flashlight pulses"
                : "1-Tap Flash SOS + Acoustic Siren + Vibration"}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Battery-Saver OLED Blackout Mode Trigger (only when active) */}
        {isBeaconActive ? (
          <TouchableOpacity
            style={styles.blackoutTriggerBtn}
            onPress={() => setBlackoutMode(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.blackoutTriggerIcon}>🔋</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.blackoutTriggerTitle}>Dim Screen to Save Battery</Text>
              <Text style={styles.blackoutTriggerDesc}>
                Blacks out display while keeping flashlight & siren active
              </Text>
            </View>
            <Text style={styles.chevron}>→</Text>
          </TouchableOpacity>
        ) : null}

        {/* Channel Controls */}
        <Text style={styles.sectionTitle}>Beacon Signal Channels</Text>
        <View style={styles.controlsCard}>
          <View style={styles.controlRow}>
            <View style={styles.controlLeft}>
              <Text style={styles.controlIcon}>🔦</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.controlTitle}>Flashlight SOS Strobe</Text>
                <Text style={styles.controlSub}>Hardware LED pulses ... --- ...</Text>
              </View>
            </View>
            <Switch
              value={enableFlashlight}
              onValueChange={setEnableFlashlight}
              trackColor={{ false: "#334155", true: "#F59E0B" }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.controlRow}>
            <View style={styles.controlLeft}>
              <Text style={styles.controlIcon}>🔊</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.controlTitle}>Acoustic Rescue Siren</Text>
                <Text style={styles.controlSub}>Piercing 3kHz whistle (plays in silent mode)</Text>
              </View>
            </View>
            <Switch
              value={enableSiren}
              onValueChange={setEnableSiren}
              trackColor={{ false: "#334155", true: "#EF4444" }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.controlRow}>
            <View style={styles.controlLeft}>
              <Text style={styles.controlIcon}>📳</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.controlTitle}>Tactile SOS Vibration</Text>
                <Text style={styles.controlSub}>Resonates against surfaces in rubble</Text>
              </View>
            </View>
            <Switch
              value={enableVibration}
              onValueChange={setEnableVibration}
              trackColor={{ false: "#334155", true: "#3B82F6" }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.controlRow}>
            <View style={styles.controlLeft}>
              <Text style={styles.controlIcon}>⚡</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.controlTitle}>Screen Visual Strobe</Text>
                <Text style={styles.controlSub}>Flashes display bright white on pulses</Text>
              </View>
            </View>
            <Switch
              value={enableScreenStrobe}
              onValueChange={setEnableScreenStrobe}
              trackColor={{ false: "#334155", true: "#F59E0B" }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Live Telemetry & Offline SMS Dispatch */}
        <Text style={styles.sectionTitle}>Last-Known Telemetry & Offline Alert</Text>
        <View style={styles.telemetryCard}>
          <View style={styles.telemetryRow}>
            <View style={styles.telemetryItem}>
              <Text style={styles.telemetryLabel}>GPS COORDINATES</Text>
              <Text style={styles.telemetryValue}>
                {loadingTelemetry
                  ? "Locating..."
                  : telemetry.latitude !== null && telemetry.longitude !== null
                  ? `${telemetry.latitude.toFixed(4)}, ${telemetry.longitude.toFixed(4)}`
                  : "No GPS fix yet"}
              </Text>
            </View>
            <View style={styles.telemetryItem}>
              <Text style={styles.telemetryLabel}>BATTERY</Text>
              <Text
                style={[
                  styles.telemetryValue,
                  telemetry.batteryPercent !== null && telemetry.batteryPercent <= 15
                    ? { color: "#F87171" }
                    : { color: "#4ADE80" },
                ]}
              >
                {telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : "N/A"}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.smsBtn}
            onPress={handleDispatchOfflineSms}
            disabled={sendingSms}
            activeOpacity={0.85}
          >
            {sendingSms ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.smsBtnText}>📲 Send Coordinates via Offline SMS</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Pure Black OLED Power-Saver Stealth Overlay */}
      {isBeaconActive && blackoutMode ? (
        <TouchableOpacity
          style={styles.blackoutOverlay}
          activeOpacity={1}
          onPress={() => setBlackoutMode(false)}
        >
          <View style={styles.blackoutDotRow}>
            <View style={[styles.blackoutIndicator, torchLit && styles.blackoutIndicatorLit]} />
            <Text style={styles.blackoutActiveText}>SOS BEACON ACTIVE</Text>
          </View>
          <Text style={styles.blackoutMeta}>
            Battery: {telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : "--"} • Torch & Siren Running
          </Text>
          <Text style={styles.blackoutWakeHint}>TAP ANYWHERE TO WAKE DISPLAY</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B1220",
  },
  screenFlashRoot: {
    backgroundColor: "#FEF08A",
  },
  hiddenTorchHost: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: "hidden",
  },
  hiddenTorchView: {
    width: 1,
    height: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: "#111C30",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    gap: 10,
  },
  backBtn: {
    paddingVertical: 6,
    paddingRight: 8,
  },
  backText: {
    color: "#93C5FD",
    fontSize: 14,
    fontWeight: "700",
  },
  headerTitle: {
    flex: 1,
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "800",
  },
  statusBadge: {
    backgroundColor: "#334155",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeLive: {
    backgroundColor: "#DC2626",
  },
  statusBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: "#111C30",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  heroBadge: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 6,
  },
  heroTitle: {
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 6,
  },
  heroDesc: {
    color: "#94A3B8",
    fontSize: 13,
    lineHeight: 19,
  },
  monoBold: {
    color: "#FDE047",
    fontWeight: "800",
  },
  morseCard: {
    backgroundColor: "#111C30",
    borderWidth: 1.5,
    borderColor: "#334155",
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
    marginBottom: 14,
  },
  morseCardLit: {
    borderColor: "#F59E0B",
    backgroundColor: "#1E222A",
  },
  morseLabel: {
    color: "#CBD5E1",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  morseRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginBottom: 10,
  },
  morseDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#334155",
  },
  morseDash: {
    width: 26,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#334155",
  },
  morseSymbolLit: {
    backgroundColor: "#FACC15",
    shadowColor: "#FACC15",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 6,
  },
  morseLetterGap: {
    marginRight: 10,
  },
  morseLetters: {
    color: "#64748B",
    fontSize: 11,
    fontWeight: "700",
  },
  noticeCard: {
    backgroundColor: "#1E293B",
    borderColor: "#475569",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  noticeText: {
    color: "#E2E8F0",
    fontSize: 12,
    lineHeight: 17,
  },
  masterBtn: {
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    borderRadius: 18,
    gap: 14,
    marginBottom: 12,
  },
  masterBtnStart: {
    backgroundColor: "#DC2626",
    shadowColor: "#DC2626",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  masterBtnStop: {
    backgroundColor: "#B91C1C",
    borderWidth: 2,
    borderColor: "#FCA5A5",
  },
  masterBtnIcon: {
    fontSize: 30,
  },
  masterBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  masterBtnSub: {
    color: "#FEE2E2",
    fontSize: 12,
    marginTop: 2,
  },
  blackoutTriggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    marginBottom: 14,
  },
  blackoutTriggerIcon: {
    fontSize: 22,
  },
  blackoutTriggerTitle: {
    color: "#4ADE80",
    fontSize: 14,
    fontWeight: "700",
  },
  blackoutTriggerDesc: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 2,
  },
  chevron: {
    color: "#64748B",
    fontSize: 18,
    fontWeight: "700",
  },
  sectionTitle: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    marginTop: 8,
    marginBottom: 8,
  },
  controlsCard: {
    backgroundColor: "#111C30",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 16,
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    gap: 10,
  },
  controlLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  controlIcon: {
    fontSize: 22,
  },
  controlTitle: {
    color: "#F1F5F9",
    fontSize: 14,
    fontWeight: "700",
  },
  controlSub: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: "#1E293B",
  },
  telemetryCard: {
    backgroundColor: "#111C30",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  telemetryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 12,
  },
  telemetryItem: {
    flex: 1,
  },
  telemetryLabel: {
    color: "#64748B",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  telemetryValue: {
    color: "#F8FAFC",
    fontSize: 14,
    fontWeight: "700",
  },
  smsBtn: {
    backgroundColor: Colors.primaryLight,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  smsBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  blackoutOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#000000",
    zIndex: 99999,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  blackoutDotRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  blackoutIndicator: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#450A0A",
  },
  blackoutIndicatorLit: {
    backgroundColor: "#EF4444",
  },
  blackoutActiveText: {
    color: "#7F1D1D",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  blackoutMeta: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 32,
  },
  blackoutWakeHint: {
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
});
