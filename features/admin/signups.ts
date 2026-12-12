import { Platform } from "react-native";
import * as XLSX from "xlsx";

/** One account, as returned by the admin_signup_report() database function. */
export interface SignupRow {
  user_id: string;
  full_name: string;
  email: string;
  company: string;
  /** A signup category value, or "incomplete" when the profile was never finished. */
  category: string;
  location: string;
  whatsapp: string;
  signed_up_at: string;
  last_sign_in_at: string | null;
  email_confirmed: boolean;
  /** "developer:<status>", "broker:<status>" or "" when the account never applied. */
  verification: string;
}

export const CATEGORY_LABELS: Record<string, string> = {
  real_estate_developer: "Real Estate Developer",
  investor: "Investor",
  banker_financial_institution: "Banker / Financial Institution",
  proptech_technology: "PropTech / Technology",
  broker_consultant: "Broker / Consultant",
  architect_designer: "Architect / Designer",
  academia: "Academia",
  incomplete: "Profile not completed",
};

/** Display order: the signup screen's order, then unfinished signups. */
export const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS);

const LOCATION_LABELS: Record<string, string> = {
  karachi: "Karachi", lahore: "Lahore", islamabad: "Islamabad", uae: "UAE", ksa: "KSA", other: "Other",
};

export const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? c;
export const locationLabel = (l: string) => LOCATION_LABELS[l] ?? l;

export type VerificationState = { label: string; status: string } | null;

/** Property Distribution verification, shown only for developers and brokers. */
export function verificationOf(row: SignupRow): VerificationState {
  if (row.verification) {
    const [kind, status] = row.verification.split(":");
    const who = kind === "developer" ? "Company" : "Broker";
    return { status, label: `${who} ${status}` };
  }
  if (row.category === "real_estate_developer" || row.category === "broker_consultant") {
    return { status: "draft", label: "Not submitted" };
  }
  return null;
}

export function summarize(rows: SignupRow[], now = Date.now()) {
  const day = 24 * 60 * 60 * 1000;
  const byCategory: Record<string, number> = {};
  let last7 = 0;
  let last30 = 0;
  let pendingVerification = 0;
  for (const r of rows) {
    byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
    const age = now - new Date(r.signed_up_at).getTime();
    if (age <= 7 * day) last7 += 1;
    if (age <= 30 * day) last30 += 1;
    if (r.verification.endsWith(":pending")) pendingVerification += 1;
  }
  const categories = CATEGORY_ORDER
    .map((key) => ({ key, label: categoryLabel(key), count: byCategory[key] ?? 0 }))
    .concat(
      Object.keys(byCategory)
        .filter((k) => !CATEGORY_ORDER.includes(k))
        .map((key) => ({ key, label: categoryLabel(key), count: byCategory[key] })),
    );
  return { total: rows.length, last7, last30, pendingVerification, categories };
}

export function matchesSearch(row: SignupRow, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [row.full_name, row.email, row.company, row.whatsapp].some((v) => v.toLowerCase().includes(q));
}

export function formatDate(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function sheetRows(rows: SignupRow[]) {
  return rows.map((r) => ({
    Name: r.full_name,
    Email: r.email,
    "WhatsApp / phone": r.whatsapp,
    Company: r.company,
    Category: categoryLabel(r.category),
    Location: locationLabel(r.location),
    "Signed up": formatDate(r.signed_up_at),
    "Last sign-in": formatDate(r.last_sign_in_at),
    "Email confirmed": r.email_confirmed ? "Yes" : "No",
    "Distribution verification": verificationOf(r)?.label ?? "",
  }));
}

/** Builds the workbook: every signup on one sheet, counts per category on another. */
export function buildWorkbook(rows: SignupRow[]) {
  const wb = XLSX.utils.book_new();
  const list = XLSX.utils.json_to_sheet(sheetRows(rows));
  list["!cols"] = [28, 32, 18, 26, 28, 12, 14, 14, 10, 24].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, list, "Signups");

  const summary = summarize(rows);
  const counts = XLSX.utils.json_to_sheet([
    ...summary.categories.filter((c) => c.count > 0).map((c) => ({ Category: c.label, Signups: c.count })),
    { Category: "Total", Signups: summary.total },
  ]);
  counts["!cols"] = [{ wch: 30 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, counts, "By category");
  return wb;
}

export function exportFileName(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `proptech-signups-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.xlsx`;
}

/** Saves the Excel file: a download on web, the share sheet (Files, email, WhatsApp) on phones. */
export async function exportSignupsToExcel(rows: SignupRow[]) {
  const wb = buildWorkbook(rows);
  const name = exportFileName();
  if (Platform.OS === "web") {
    XLSX.writeFile(wb, name);
    return;
  }
  const { File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
  const Sharing = require("expo-sharing") as typeof import("expo-sharing");
  const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing isn't available on this device.");
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    dialogTitle: "Export signups",
    UTI: "org.openxmlformats.spreadsheetml.sheet",
  });
}
