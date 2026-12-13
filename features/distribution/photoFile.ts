import { Platform } from "react-native";
import { Asset } from "expo-asset";
import * as ImagePicker from "expo-image-picker";
import type { UploadFile } from "./remote";

const MAX_BYTES = 10 * 1024 * 1024;
/** Longest side after resizing on web; large enough for full screen, small enough to load fast. */
const MAX_SIDE = 1800;
const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function readUri(uri: string): Promise<Uint8Array> {
  if (Platform.OS === "web") return new Uint8Array(await (await fetch(uri)).arrayBuffer());
  // Loaded lazily so the web bundle never touches the native module.
  const { File } = require("expo-file-system") as typeof import("expo-file-system");
  return new File(uri).bytes();
}

/** Web: shrinks a large picture in the browser and saves it as JPG. */
async function shrinkOnWeb(uri: string): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(await (await fetch(uri)).blob());
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; // transparent PNGs would turn black in a JPG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("The picture could not be read.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Opens the photo library for one or more pictures. Empty if cancelled; throws with a clear message if one can't be used. */
export async function pickPhotos(): Promise<UploadFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], allowsMultipleSelection: true, orderedSelection: true, quality: 0.75,
  });
  if (result.canceled) return [];
  const files: UploadFile[] = [];
  for (const asset of result.assets) {
    const name = asset.fileName ?? "image.jpg"; // a camera-style name gives an empty caption
    if (Platform.OS === "web") {
      const bytes = await shrinkOnWeb(asset.uri).catch(() => {
        throw new Error(`${name} could not be opened. Use a JPG, PNG or WEBP picture.`);
      });
      files.push({ name, mimeType: "image/jpeg", bytes });
      continue;
    }
    // The picker re-encodes pictures, so trust the file it wrote rather than the original name.
    const mimeType = TYPES[(asset.uri.split(".").pop() ?? "").toLowerCase()] ?? asset.mimeType ?? "";
    if (!Object.values(TYPES).includes(mimeType)) throw new Error(`${name}: use a JPG, PNG or WEBP picture.`);
    const bytes = await readUri(asset.uri);
    if (bytes.length > MAX_BYTES) throw new Error(`${name} is larger than 10 MB.`);
    files.push({ name, mimeType, bytes });
  }
  return files;
}

/** Reads a JPG shipped with the app so it can be uploaded. */
export async function readBuiltInPhoto(source: unknown, name: string): Promise<UploadFile> {
  let asset = Asset.fromModule(source as number);
  if (Platform.OS !== "web") {
    // In an Android store build this is only a resource name, which counts as "downloaded" but is
    // not a readable file. A fresh Asset makes downloadAsync copy it to a real one.
    if (asset.localUri && !asset.localUri.includes(":")) {
      asset = new Asset({ name: asset.name, type: asset.type, hash: asset.hash, uri: asset.uri });
    }
    await asset.downloadAsync();
  }
  return { name, mimeType: "image/jpeg", bytes: await readUri(asset.localUri ?? asset.uri) };
}
