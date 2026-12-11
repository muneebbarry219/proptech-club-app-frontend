// ─────────────────────────────────────────────────────────────
// Read-side rules and form checks shared by the screens.
// All writes go to Supabase (see remote.ts); the database enforces
// the same rules again in RLS policies and dist_* functions.
// ─────────────────────────────────────────────────────────────
import { normalizeEmail, normalizePhone } from "./format";
import type { DistributionState, PaymentPlan, PkCity, Project, Unit } from "./types";

export interface ProjectInput {
  name: string;
  city: string;
  country: string;
  district: string;
  description: string;
  handover: string;
  commissionRate: number;
  currency?: Project["currency"];
  status: Project["status"];
  amenities: string[];
}

export interface BrokerApplication {
  agency: string;
  contactName: string;
  phone: string;
  email: string;
  city: PkCity;
  licenseNo: string;
}

export interface DeveloperApplication {
  name: string;
  country: string;
  city: string;
  tagline: string;
  website: string;
  contactName: string;
  designation: string;
  phone: string;
  email: string;
  licenseNo: string;
  address: string;
}

export interface LeadInput {
  fullName: string;
  phone: string;
  email: string;
  city: string;
  budgetUsd: number | null;
  interestProjectId: string | null;
  notes: string;
}

export interface ImportSummary {
  created: number;
  updated: number;
  unchanged: number;
  conflicts: Array<{ code: string; message: string }>;
}

export type PlanInput = Omit<PaymentPlan, "id"> & { id?: string };

export const MAX_COMMISSION_PCT = 15;

// ── Visibility ────────────────────────────────────────────────

export function brokerHasProjectAccess(state: DistributionState, brokerId: string, projectId: string) {
  const broker = state.brokers.find((b) => b.id === brokerId);
  const project = state.projects.find((p) => p.id === projectId);
  if (!broker || broker.status !== "approved" || !project || project.status !== "active") return false;
  return state.access.some((a) => a.brokerId === brokerId && a.projectId === projectId);
}

export function brokerCanSeeUnit(state: DistributionState, brokerId: string, unit: Unit) {
  if (!brokerHasProjectAccess(state, brokerId, unit.projectId)) return false;
  return unit.allocatedBrokerId === null || unit.allocatedBrokerId === brokerId;
}

export function hasOpenReservation(state: DistributionState, unitId: string) {
  return (
    state.reservations.some((r) => r.unitId === unitId && r.status === "requested") ||
    state.sales.some((s) => s.unitId === unitId && (s.stage === "booked" || s.stage === "sold"))
  );
}

/**
 * Early warning in the buyer form. Brokers only see their own leads, so this catches
 * duplicates of their own buyers; protection against other brokers is enforced by the server.
 */
export function findProtectedLead(state: DistributionState, phone: string, email: string, excludeBrokerId: string | null, now = Date.now()) {
  const p = normalizePhone(phone);
  const e = email.trim() ? normalizeEmail(email) : null;
  return state.leads.find((l) => {
    if (l.status === "lost" || !l.brokerId || l.brokerId === excludeBrokerId) return false;
    if (!l.protectedUntil || new Date(l.protectedUntil).getTime() < now) return false;
    return (p.length >= 7 && normalizePhone(l.phone) === p) || (e !== null && normalizeEmail(l.email) === e);
  });
}

// ── Form checks (return an error message, or null when valid) ──

export function checkProject(input: Partial<ProjectInput>): string | null {
  if (input.name !== undefined && !input.name.trim()) return "Project name is required.";
  if (input.commissionRate !== undefined && !(input.commissionRate >= 0 && input.commissionRate <= MAX_COMMISSION_PCT)) {
    return `Commission rate must be between 0 and ${MAX_COMMISSION_PCT}%.`;
  }
  return null;
}

export function checkPlan(plan: PlanInput): string | null {
  if (!plan.name.trim()) return "Plan name is required.";
  const total = plan.downPaymentPct + plan.installmentPct + plan.handoverPct;
  if (Math.abs(total - 100) > 0.01) return `Percentages must add up to 100% (currently ${total}%).`;
  if (plan.installmentPct > 0 && plan.installmentCount < 1) return "Add the number of installments.";
  return null;
}

export function checkBrokerApplication(input: BrokerApplication): string | null {
  const required: Array<[keyof BrokerApplication, string]> = [
    ["agency", "Agency name"], ["contactName", "Contact name"], ["phone", "Phone"], ["email", "Email"], ["licenseNo", "Registration / license no."],
  ];
  for (const [key, label] of required) {
    if (!String(input[key]).trim()) return `${label} is required.`;
  }
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) return "Enter a valid email address.";
  return null;
}

export function checkDeveloperApplication(input: DeveloperApplication): string | null {
  const required: Array<[keyof DeveloperApplication, string]> = [
    ["name", "Company name"], ["country", "Country"], ["contactName", "Contact person"], ["phone", "Phone"],
    ["email", "Email"], ["licenseNo", "NTN number"],
  ];
  for (const [key, label] of required) {
    if (!input[key].trim()) return `${label} is required.`;
  }
  if (normalizePhone(input.phone).length < 7) return "Enter a valid phone number.";
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) return "Enter a valid email address.";
  return null;
}

export function checkLead(input: LeadInput): string | null {
  if (!input.fullName.trim()) return "Buyer name is required.";
  if (normalizePhone(input.phone).length < 7) return "Enter the buyer's mobile number.";
  if (input.email.trim() && !/^\S+@\S+\.\S+$/.test(input.email.trim())) return "Enter a valid email address.";
  return null;
}

