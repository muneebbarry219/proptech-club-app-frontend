import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as XLSX from "xlsx";

export type PickedInventory = { fileName: string; text: string; sheetName?: string };

const EXCEL_EXT = /\.(xlsx|xlsm|xls|ods)$/i;
const TEXT_EXT = /\.(csv|tsv|txt)$/i;

const PICKER_TYPES = [
  "text/csv",
  "text/comma-separated-values",
  "text/tab-separated-values",
  "text/plain",
  "application/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
  // Some Android file managers report CSV/XLSX as a generic binary type.
  "application/octet-stream",
];

export async function readBytes(asset: DocumentPicker.DocumentPickerAsset): Promise<Uint8Array> {
  if (Platform.OS === "web") {
    if (asset.file) return new Uint8Array(await asset.file.arrayBuffer());
    const res = await fetch(asset.uri);
    return new Uint8Array(await res.arrayBuffer());
  }
  // Loaded lazily so the web bundle never touches the native module.
  const { File } = require("expo-file-system") as typeof import("expo-file-system");
  return new File(asset.uri).bytes();
}

function utf8Decode(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let cp = b;
    if (b >= 0xf0) cp = ((b & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    else if (b >= 0xe0) cp = ((b & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    else if (b >= 0xc0) cp = ((b & 0x1f) << 6) | (bytes[i++] & 0x3f);
    out += String.fromCodePoint(cp > 0x10ffff ? 0xfffd : cp);
  }
  return out;
}

function decodeText(bytes: Uint8Array) {
  const text = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8").decode(bytes) : utf8Decode(bytes);
  return text.replace(/^﻿/, "");
}

/** Converts the first non-empty sheet of a workbook to CSV text that parseInventory understands. */
function workbookToCsv(bytes: Uint8Array) {
  const wb = XLSX.read(bytes, { type: "array" });
  for (const name of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[name], { blankrows: false, rawNumbers: true, strip: true });
    if (csv.trim()) return { text: csv, sheetName: name };
  }
  throw new Error("The workbook has no data in any sheet.");
}

/**
 * Opens the system file picker for a CSV or Excel file and returns its rows as delimited text.
 * Resolves to null if the user cancels.
 */
export async function pickInventoryFile(): Promise<PickedInventory | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === "web" ? [".csv", ".tsv", ".txt", ".xlsx", ".xls", ".xlsm", ".ods"] : PICKER_TYPES,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const fileName = asset.name ?? "inventory";
  const bytes = await readBytes(asset);
  if (!bytes.length) throw new Error("The file is empty.");

  const mime = asset.mimeType ?? "";
  const looksExcel =
    EXCEL_EXT.test(fileName) || /spreadsheet|ms-excel/.test(mime) ||
    // XLSX/ODS are zip files ("PK"), legacy XLS starts with the OLE signature D0 CF.
    (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);

  if (looksExcel && !TEXT_EXT.test(fileName)) {
    const { text, sheetName } = workbookToCsv(bytes);
    return { fileName, text, sheetName };
  }
  return { fileName, text: decodeText(bytes) };
}
