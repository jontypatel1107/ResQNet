import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import {
  VOICE_SAMPLE_PHRASES,
  VoiceSosExtraction,
  processVoiceAudioSos,
  processVoiceTranscriptSos,
} from "../services/voiceSosService";
import { Colors } from "../constants/colors";

type VoiceSosModalProps = {
  visible: boolean;
  onClose: () => void;
  onApplyExtraction: (extraction: VoiceSosExtraction, autoDispatch: boolean) => void;
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: "#DC2626",
  high: "#EA580C",
  medium: "#D97706",
  normal: "#2563EB",
};

export default function VoiceSosModal({
  visible,
  onClose,
  onApplyExtraction,
}: VoiceSosModalProps) {
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  const [transcriptInput, setTranscriptInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<VoiceSosExtraction | null>(null);

  const pressStartTimeRef = useRef<number>(0);

  const startRecording = async () => {
    if (recorderState.isRecording || analyzing) return;
    setStatusNotice(null);

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setStatusNotice(
          "Microphone permission denied. You can still use your keyboard voice mic below."
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      pressStartTimeRef.current = Date.now();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not start voice recording.";
      setStatusNotice(msg);
    }
  };

  const stopAndAnalyzeRecording = async () => {
    if (!recorderState.isRecording) return;

    try {
      setAnalyzing(true);
      await audioRecorder.stop();
      if (Platform.OS !== "web") {
        await setAudioModeAsync({ allowsRecording: false });
      }

      const uri = audioRecorder.uri;
      if (!uri) {
        setStatusNotice("No audio captured. Hold the button longer or use keyboard dictation below.");
        return;
      }

      const result = await processVoiceAudioSos(uri);
      if (result.ok && result.extraction) {
        setExtraction(result.extraction);
        setTranscriptInput(result.extraction.transcript);
        setStatusNotice(`Analyzed via ${result.extraction.provider}`);
      } else {
        setStatusNotice(
          result.message ||
            "Tap the text box below and press your keyboard mic 🎤 to speak offline."
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to analyze voice recording.";
      setStatusNotice(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePressIn = () => {
    if (!recorderState.isRecording) {
      void startRecording();
    }
  };

  const handlePressOut = () => {
    if (!recorderState.isRecording) return;
    const heldMs = Date.now() - pressStartTimeRef.current;
    // If held >= 650ms, treat as hold-to-speak and auto-stop on release;
    // short tap keeps recording active until tapped again.
    if (heldMs >= 650) {
      void stopAndAnalyzeRecording();
    }
  };

  const handleTapToggle = () => {
    if (recorderState.isRecording) {
      const heldMs = Date.now() - pressStartTimeRef.current;
      if (heldMs < 650) {
        // User did a quick tap to start; stay recording until next tap
        return;
      }
      void stopAndAnalyzeRecording();
    }
  };

  const handleAnalyzeText = async (overrideText?: string) => {
    const raw = (overrideText ?? transcriptInput).trim();
    if (!raw) {
      Alert.alert("Voice Text Required", "Speak into your keyboard mic or choose a quick phrase.");
      return;
    }

    try {
      setAnalyzing(true);
      setStatusNotice(null);
      if (overrideText !== undefined) {
        setTranscriptInput(overrideText);
      }
      const res = await processVoiceTranscriptSos(raw);
      setExtraction(res);
    } finally {
      setAnalyzing(false);
    }
  };

  const elapsedSec = Math.floor((recorderState.durationMillis || 0) / 1000);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.micBadge}>
                <Text style={styles.micBadgeIcon}>🎙️</Text>
              </View>
              <View>
                <Text style={styles.title}>AI Voice-to-SOS Intake</Text>
                <Text style={styles.subtitle}>Hands-free emergency triage & auto-dispatch</Text>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Hold-to-Speak Panic Button */}
            <TouchableOpacity
              style={[
                styles.panicMicBtn,
                recorderState.isRecording && styles.panicMicBtnActive,
                analyzing && styles.panicMicBtnDisabled,
              ]}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              onPress={handleTapToggle}
              disabled={analyzing}
              activeOpacity={0.85}
            >
              {analyzing ? (
                <ActivityIndicator size="large" color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.panicMicIcon}>
                    {recorderState.isRecording ? "🔴" : "🎙️"}
                  </Text>
                  <Text style={styles.panicMicTitle}>
                    {recorderState.isRecording
                      ? `LISTENING... 0:${String(elapsedSec).padStart(2, "0")}`
                      : "HOLD TO SPEAK SOS"}
                  </Text>
                  <Text style={styles.panicMicSub}>
                    {recorderState.isRecording
                      ? "Release to transcribe & auto-triage"
                      : "Describe injuries, trapped victims, water level, & landmark"}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {recorderState.isRecording ? (
              <TouchableOpacity
                style={styles.stopNowBtn}
                onPress={() => void stopAndAnalyzeRecording()}
              >
                <Text style={styles.stopNowText}>⏹ Stop & Analyze Recording</Text>
              </TouchableOpacity>
            ) : null}

            {statusNotice ? (
              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>ℹ️ {statusNotice}</Text>
              </View>
            ) : null}

            {/* Keyboard Voice Dictation Input (works 100% offline with OS Mic) */}
            <Text style={styles.sectionLabel}>VOICE DICTATION / TRANSCRIPT</Text>
            <TextInput
              style={styles.transcriptInput}
              placeholder='Tap keyboard Mic 🎤 and speak: e.g. "My roof collapsed near SG Highway, water is rising, my elderly mother has asthma"'
              placeholderTextColor="#64748B"
              multiline
              numberOfLines={3}
              value={transcriptInput}
              onChangeText={setTranscriptInput}
            />

            <TouchableOpacity
              style={styles.analyzeTextBtn}
              onPress={() => void handleAnalyzeText()}
              disabled={analyzing}
            >
              <Text style={styles.analyzeTextBtnLabel}>🤖 Extract Emergency & Triage Score</Text>
            </TouchableOpacity>

            {/* Quick Voice Sample Presets */}
            <Text style={styles.sectionLabel}>QUICK TEST VOICE PHRASES</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.samplesRow}>
              {VOICE_SAMPLE_PHRASES.map((phrase, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.sampleChip}
                  onPress={() => void handleAnalyzeText(phrase)}
                >
                  <Text style={styles.sampleChipText} numberOfLines={2}>
                    &ldquo;{phrase}&rdquo;
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Extracted Triage Preview */}
            {extraction ? (
              <View style={styles.previewCard}>
                <View style={styles.previewHeader}>
                  <Text style={styles.previewHeaderTitle}>🤖 Smart Triage Extraction</Text>
                  <View
                    style={[
                      styles.prioBadge,
                      { backgroundColor: PRIORITY_COLORS[extraction.priority] || "#EA580C" },
                    ]}
                  >
                    <Text style={styles.prioBadgeText}>
                      {extraction.priority.toUpperCase()} · {extraction.triageScore}/100
                    </Text>
                  </View>
                </View>

                <Text style={styles.previewMeta}>
                  Category:{" "}
                  <Text style={styles.previewMetaBold}>{extraction.category.toUpperCase()}</Text>
                  {extraction.locationHint ? `  •  Landmark: ${extraction.locationHint}` : ""}
                </Text>

                <Text style={styles.previewTitle}>{extraction.title}</Text>

                {extraction.triageFlags.length > 0 ? (
                  <View style={styles.flagsWrap}>
                    {extraction.triageFlags.map((flag) => (
                      <View key={flag} style={styles.flagPill}>
                        <Text style={styles.flagText}>⚠️ {flag.replace(/_/g, " ")}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={styles.applyRow}>
                  <TouchableOpacity
                    style={styles.fillOnlyBtn}
                    onPress={() => onApplyExtraction(extraction, false)}
                  >
                    <Text style={styles.fillOnlyText}>Fill Form</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.dispatchNowBtn}
                    onPress={() => onApplyExtraction(extraction, true)}
                  >
                    <Text style={styles.dispatchNowText}>🚨 Auto-Fill & Broadcast SOS</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.8)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    zIndex: 9999,
  },
  card: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    maxHeight: "90%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  micBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    alignItems: "center",
    justifyContent: "center",
  },
  micBadgeIcon: {
    fontSize: 18,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 11,
    color: "#64748B",
    marginTop: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#475569",
  },
  scroll: {
    maxHeight: 540,
  },
  panicMicBtn: {
    backgroundColor: "#0F172A",
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#334155",
  },
  panicMicBtnActive: {
    backgroundColor: "#DC2626",
    borderColor: "#FCA5A5",
  },
  panicMicBtnDisabled: {
    opacity: 0.7,
  },
  panicMicIcon: {
    fontSize: 32,
    marginBottom: 6,
  },
  panicMicTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  panicMicSub: {
    color: "#CBD5E1",
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
  },
  stopNowBtn: {
    marginTop: 8,
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  stopNowText: {
    color: "#B91C1C",
    fontSize: 12,
    fontWeight: "800",
  },
  noticeBox: {
    marginTop: 10,
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  noticeText: {
    color: "#1E40AF",
    fontSize: 11,
    lineHeight: 16,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.7,
    marginTop: 14,
    marginBottom: 6,
  },
  transcriptInput: {
    backgroundColor: "#F8FAFC",
    borderColor: "#CBD5E1",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    minHeight: 72,
    fontSize: 13,
    color: "#0F172A",
    textAlignVertical: "top",
  },
  analyzeTextBtn: {
    marginTop: 8,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  analyzeTextBtnLabel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  samplesRow: {
    flexDirection: "row",
  },
  sampleChip: {
    width: 210,
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    marginRight: 8,
  },
  sampleChipText: {
    fontSize: 11,
    color: "#92400E",
    fontWeight: "600",
    lineHeight: 15,
  },
  previewCard: {
    marginTop: 14,
    backgroundColor: "#F8FAFC",
    borderColor: "#CBD5E1",
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
    gap: 8,
  },
  previewHeaderTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0F172A",
  },
  prioBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  prioBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  previewMeta: {
    fontSize: 11,
    color: "#475569",
    marginBottom: 4,
  },
  previewMetaBold: {
    fontWeight: "800",
    color: "#0F172A",
  },
  previewTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 8,
  },
  flagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 12,
  },
  flagPill: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  flagText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#B91C1C",
    textTransform: "capitalize",
  },
  applyRow: {
    flexDirection: "row",
    gap: 8,
  },
  fillOnlyBtn: {
    flex: 1,
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  fillOnlyText: {
    color: "#1E293B",
    fontSize: 12,
    fontWeight: "800",
  },
  dispatchNowBtn: {
    flex: 2,
    backgroundColor: "#DC2626",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  dispatchNowText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
});
