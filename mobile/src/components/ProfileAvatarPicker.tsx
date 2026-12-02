import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Colors } from "../constants/colors";
import { pickAndUploadImage } from "../services/uploadService";

type ProfileAvatarPickerProps = {
  imageUrl?: string | null;
  fallbackLabel: string;
  accentColor?: string;
  onImageUploaded: (url: string) => Promise<void>;
};

export default function ProfileAvatarPicker({
  imageUrl,
  fallbackLabel,
  accentColor = Colors.primaryLight,
  onImageUploaded,
}: ProfileAvatarPickerProps) {
  const [uploading, setUploading] = useState(false);

  const handleUploadFrom = async (source: "camera" | "gallery") => {
    try {
      setUploading(true);
      const res = await pickAndUploadImage({ source, folder: "profiles" });
      if (res.cancelled) return;
      if (res.ok && res.image?.url) {
        await onImageUploaded(res.image.url);
      } else {
        Alert.alert("Avatar Upload Failed", res.error || "Could not upload profile photo.");
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePress = () => {
    if (uploading) return;
    Alert.alert("Update Profile Photo", "Choose how to update your ResQNet avatar:", [
      { text: "Cancel", style: "cancel" },
      { text: "📷 Take Photo", onPress: () => void handleUploadFrom("camera") },
      { text: "🖼️ Choose from Gallery", onPress: () => void handleUploadFrom("gallery") },
    ]);
  };

  return (
    <TouchableOpacity style={styles.wrap} onPress={handlePress} activeOpacity={0.85}>
      <View style={[styles.avatarCircle, { backgroundColor: accentColor }]}>
        {imageUrl ? (
          <Image source={{ uri: imageUrl }} style={styles.avatarImg} />
        ) : (
          <Text style={styles.avatarText}>{fallbackLabel}</Text>
        )}

        {uploading ? (
          <View style={styles.loadingMask}>
            <ActivityIndicator color="#FFFFFF" size="small" />
          </View>
        ) : null}
      </View>

      <View style={styles.editBadge}>
        <Text style={styles.editBadgeText}>📷</Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "relative",
    marginBottom: 12,
  },
  avatarCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
  },
  avatarText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  loadingMask: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  editBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  editBadgeText: {
    fontSize: 13,
  },
});
