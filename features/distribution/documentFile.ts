import * as DocumentPicker from "expo-document-picker";
import { readBytes } from "./inventoryFile";

/** A verification document chosen on the device, ready to upload. */
export type PickedDocument = { name: string; mimeType: string; bytes: Uint8Array };

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Opens the file picker for a PDF or photo. Returns null if cancelled; throws with a clear message if the file is not allowed. */
export async function pickDocument(): Promise<PickedDocument | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const ext = (asset.name.split(".").pop() ?? "").toLowerCase();
  const mimeType = TYPES[ext] ?? (Object.values(TYPES).includes(asset.mimeType ?? "") ? asset.mimeType! : "");
  if (!mimeType) throw new Error("Choose a PDF, JPG, PNG or WEBP file.");
  const bytes = await readBytes(asset);
  if (bytes.length > MAX_BYTES) throw new Error("The file is larger than 10 MB.");
  if (bytes.length === 0) throw new Error("The file is empty.");
  return { name: asset.name, mimeType, bytes };
}
