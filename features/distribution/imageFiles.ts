import * as DocumentPicker from "expo-document-picker";
import { readBytes } from "./inventoryFile";

/** An image chosen on the device, ready to upload to the project media bucket. */
export type PickedImage = { name: string; mimeType: string; bytes: Uint8Array };

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * Opens the file picker for one or more JPG, PNG or WEBP images.
 * Returns [] if cancelled; throws with a clear message if a file is not allowed.
 */
export async function pickImages(): Promise<PickedImage[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["image/jpeg", "image/png", "image/webp"],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled || !result.assets?.length) return [];
  const picked: PickedImage[] = [];
  for (const asset of result.assets) {
    const ext = (asset.name.split(".").pop() ?? "").toLowerCase();
    const mimeType = TYPES[ext] ?? (Object.values(TYPES).includes(asset.mimeType ?? "") ? asset.mimeType! : "");
    if (!mimeType) throw new Error(`${asset.name}: choose JPG, PNG or WEBP images.`);
    const bytes = await readBytes(asset);
    if (bytes.length > MAX_BYTES) throw new Error(`${asset.name} is larger than 10 MB.`);
    if (bytes.length === 0) throw new Error(`${asset.name} is empty.`);
    picked.push({ name: asset.name, mimeType, bytes });
  }
  return picked;
}
