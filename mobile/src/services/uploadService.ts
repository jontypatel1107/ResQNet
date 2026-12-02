import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api } from "./api";

export type UploadFolder = "emergencies" | "hazards" | "profiles";

export interface UploadedImage {
  url: string;
  publicId?: string;
}

export interface PickUploadResult {
  ok: boolean;
  cancelled?: boolean;
  image?: UploadedImage;
  error?: string;
}

/**
 * Picks an image from Camera or Gallery and uploads it to Cloudinary via ResQNet backend.
 */
export async function pickAndUploadImage(options: {
  source: "camera" | "gallery";
  folder: UploadFolder;
}): Promise<PickUploadResult> {
  const { source, folder } = options;

  try {
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        return { ok: false, error: "Camera permission is required to take a photo." };
      }
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        return { ok: false, error: "Photo library permission is required to choose an image." };
      }
    }

    const pickerOptions: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      allowsEditing: folder === "profiles",
      aspect: folder === "profiles" ? [1, 1] : undefined,
      quality: 0.75,
    };

    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { ok: false, cancelled: true };
    }

    const asset = result.assets[0];
    return await uploadLocalImageUri(asset.uri, folder, asset.mimeType || undefined);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Could not capture or pick image.";
    return { ok: false, error: msg };
  }
}

/**
 * Uploads an existing local file/content URI to /api/uploads/image -> Cloudinary.
 */
export async function uploadLocalImageUri(
  uri: string,
  folder: UploadFolder,
  mimeType?: string
): Promise<PickUploadResult> {
  try {
    const formData = new FormData();
    const ext = mimeType?.includes("png") ? "png" : mimeType?.includes("webp") ? "webp" : "jpg";
    const resolvedMime =
      mimeType && mimeType.startsWith("image/") ? mimeType : `image/${ext === "jpg" ? "jpeg" : ext}`;

    if (Platform.OS === "web") {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      formData.append("image", blob, `upload.${ext}`);
    } else {
      formData.append("image", {
        uri,
        name: `resqnet_${Date.now()}.${ext}`,
        type: resolvedMime,
      } as unknown as Blob);
    }

    const res = await api.post(`/uploads/image?folder=${encodeURIComponent(folder)}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 30000,
    });

    if (res.data?.success && res.data?.data?.url) {
      return {
        ok: true,
        image: {
          url: res.data.data.url,
          publicId: res.data.data.publicId,
        },
      };
    }

    return {
      ok: false,
      error: res.data?.message || "Server did not return an uploaded image URL.",
    };
  } catch (err: unknown) {
    const anyErr = err as { response?: { data?: { message?: string } }; message?: string };
    return {
      ok: false,
      error:
        anyErr?.response?.data?.message ||
        anyErr?.message ||
        "Image upload failed. Check your internet connection.",
    };
  }
}
