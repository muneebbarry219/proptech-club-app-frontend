import { Platform } from "react-native";
import * as XLSX from "xlsx";
import type { PassReportRow } from "./api";

function formatDateTime(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Saves the pass list as Excel: a download on web, the share sheet on phones. */
export async function exportPassesToExcel(rows: PassReportRow[], eventTitle: string) {
  const sheet = XLSX.utils.json_to_sheet(
    rows.map((row, index) => ({
      "#": index + 1,
      Name: row.full_name,
      Designation: row.designation,
      Company: row.company,
      Email: row.email ?? "",
      WhatsApp: row.whatsapp ?? "",
      "Pass created": formatDateTime(row.created_at),
      "Last updated": formatDateTime(row.updated_at),
    })),
  );
  sheet["!cols"] = [{ wch: 5 }, { wch: 26 }, { wch: 24 }, { wch: 26 }, { wch: 30 }, { wch: 18 }, { wch: 20 }, { wch: 20 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Entry passes");

  const slug = eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
  const name = `${slug}-passes-${new Date().toISOString().slice(0, 10)}.xlsx`;

  if (Platform.OS === "web") {
    XLSX.writeFile(workbook, name);
    return;
  }
  const { File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
  const Sharing = require("expo-sharing") as typeof import("expo-sharing");
  const bytes = new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    dialogTitle: "Export entry passes",
    UTI: "org.openxmlformats.spreadsheetml.sheet",
  });
}
