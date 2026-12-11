import type { Currency, PaymentPlan } from "./types";

/** Reservation hold: how long a unit stays "blocked" waiting for developer approval. */
export const RESERVATION_HOLD_HOURS = 72;
/** Lead protection: how long a registered buyer stays locked to the registering broker. */
export const LEAD_PROTECTION_DAYS = 90;
/**
 * Indicative PKR reference shown to Pakistani brokers next to USD prices.
 * USD remains the contract currency; keep this rate current.
 */
export const INDICATIVE_PKR_PER_USD = 280;

/** City picked on the signup profile, used to prefill verification forms. */
export function cityFromLocation(location?: string | null): string {
  const map: Record<string, string> = { karachi: "Karachi", lahore: "Lahore", islamabad: "Islamabad" };
  return location ? map[location] ?? "" : "";
}

/** Country implied by the signup location. */
export function countryFromLocation(location?: string | null): string {
  if (location === "uae") return "United Arab Emirates";
  if (location === "ksa") return "Saudi Arabia";
  if (location === "karachi" || location === "lahore" || location === "islamabad") return "Pakistan";
  return "";
}

function groupThousands(value: number) {
  const [whole, fraction] = Math.abs(value).toFixed(0).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}${grouped}${fraction ? `.${fraction}` : ""}`;
}

export function usd(value: number) {
  return `$${groupThousands(Math.round(value))}`;
}

/** Compact USD: $1.2M, $845K */
export function usdCompact(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `$${Math.round(value / 1_000)}K`;
  return usd(value);
}

/** Trims trailing zeros: 6.50 → "6.5", 7.00 → "7". */
function short(value: number, digits: number) {
  return String(Number(value.toFixed(digits)));
}

/** A price in the project's currency: $214,500 or PKR 65,000,000. */
export function money(value: number, currency: Currency = "USD") {
  return currency === "PKR" ? `PKR ${groupThousands(Math.round(value))}` : usd(value);
}

/** Compact price: $1.2M, or PKR 6.5 Cr / PKR 45 Lac. */
export function moneyCompact(value: number, currency: Currency = "USD") {
  if (currency !== "PKR") return usdCompact(value);
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `PKR ${short(value / 10_000_000, 2)} Cr`;
  if (abs >= 100_000) return `PKR ${short(value / 100_000, 1)} Lac`;
  return money(value, "PKR");
}

/** Converts to USD for totals that mix projects, at the indicative rate. */
export function toUsd(value: number, currency: Currency = "USD") {
  return currency === "PKR" ? value / INDICATIVE_PKR_PER_USD : value;
}

export function pkrIndicative(valueUsd: number) {
  const pkr = valueUsd * INDICATIVE_PKR_PER_USD;
  if (pkr >= 10_000_000) return `≈ PKR ${(pkr / 10_000_000).toFixed(2)} Cr`;
  if (pkr >= 100_000) return `≈ PKR ${(pkr / 100_000).toFixed(1)} Lac`;
  return `≈ PKR ${groupThousands(pkr)}`;
}

export function pct(value: number, digits = 0) {
  return `${value.toFixed(digits)}%`;
}

export function shortDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function relativeTime(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "—";
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const hours = Math.round(abs / 3_600_000);
  const label = hours < 1 ? "<1h" : hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
  return diff >= 0 ? `in ${label}` : `${label} ago`;
}

export function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  // Treat 03xx-xxxxxxx and 923xx-xxxxxxx as the same Pakistani mobile number.
  if (digits.startsWith("0092")) return digits.slice(2);
  if (digits.startsWith("03") && digits.length === 11) return `92${digits.slice(1)}`;
  return digits;
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export interface PlanScheduleLine {
  label: string;
  pct: number;
  amountUsd: number;
}

export function paymentSchedule(plan: PaymentPlan, priceUsd: number): PlanScheduleLine[] {
  const lines: PlanScheduleLine[] = [];
  if (plan.downPaymentPct > 0) {
    lines.push({ label: "Down payment (on booking)", pct: plan.downPaymentPct, amountUsd: (priceUsd * plan.downPaymentPct) / 100 });
  }
  if (plan.installmentPct > 0 && plan.installmentCount > 0) {
    const each = plan.installmentPct / plan.installmentCount;
    lines.push({
      label: `${plan.installmentCount} × ${plan.installmentFrequency} installments`,
      pct: plan.installmentPct,
      amountUsd: (priceUsd * each) / 100,
    });
  }
  if (plan.handoverPct > 0) {
    lines.push({ label: "On handover", pct: plan.handoverPct, amountUsd: (priceUsd * plan.handoverPct) / 100 });
  }
  return lines;
}

export function planSummary(plan: PaymentPlan) {
  const parts = [`${plan.downPaymentPct}% down`];
  if (plan.installmentPct > 0) parts.push(`${plan.installmentPct}% over ${plan.installmentCount} ${plan.installmentFrequency === "monthly" ? "months" : "quarters"}`);
  if (plan.handoverPct > 0) parts.push(`${plan.handoverPct}% on handover`);
  return parts.join(" · ");
}

let idCounter = 0;
export function newId(prefix: string) {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}
