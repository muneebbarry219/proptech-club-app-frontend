// ─────────────────────────────────────────────────────────────
// International Real Estate Distribution — domain types (app side)
// Mirrors supabase/migrations/20261209000000_distribution_platform.sql
// ─────────────────────────────────────────────────────────────

export type UnitStatus = "available" | "blocked" | "reserved" | "sold";
export type ProjectStatus = "draft" | "active" | "archived";
export type BrokerStatus = "pending" | "approved" | "rejected" | "suspended";
export type LeadStatus = "new" | "contacted" | "qualified" | "reserved" | "won" | "lost";
export type LeadSource = "broker" | "landtrack_campaign" | "developer_referral";
export type ReservationStatus = "requested" | "approved" | "rejected" | "expired" | "cancelled";
export type SaleStage = "booked" | "sold" | "cancelled";
export type CommissionStatus = "pending" | "earned" | "paid" | "void";
export type CollateralKind = "brochure" | "floor_plans" | "price_list" | "video" | "other";
export type PkCity = "Karachi" | "Lahore" | "Islamabad" | "Rawalpindi" | "Faisalabad" | "Multan" | "Peshawar";

export const PK_CITIES: PkCity[] = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar"];
export const UNIT_STATUSES: UnitStatus[] = ["available", "blocked", "reserved", "sold"];
export const LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "qualified", "reserved", "won", "lost"];

export type DeveloperStatus = "pending" | "approved" | "rejected" | "suspended";

export interface Developer {
  id: string;
  name: string;
  country: string;
  city: string;
  tagline: string;
  website: string;
  /** Only approved companies can create projects and work with brokers. */
  status: DeveloperStatus;
  documentsVerified: boolean;
  /** The account that registered the company itself (null when LandTrack created it). */
  createdBy: string | null;
  appliedAt: string;
  approvedAt: string | null;
}

/** Private verification details. Visible only to the company's own members and LandTrack admins. */
export interface DeveloperKyc {
  developerId: string;
  contactName: string;
  designation: string;
  phone: string;
  email: string;
  licenseNo: string;
  address: string;
  /** Storage paths (bucket dist-kyc) of the uploaded NTN certificate and CNIC; "" if not uploaded. */
  ntnPath: string;
  cnicPath: string;
  /** LandTrack's note to the developer, e.g. why an application was rejected. */
  reviewNote: string;
}

export interface PaymentPlan {
  id: string;
  name: string;
  /** % paid on booking */
  downPaymentPct: number;
  /** % spread across installments before handover */
  installmentPct: number;
  installmentCount: number;
  installmentFrequency: "monthly" | "quarterly";
  /** % paid on handover (remaining balance) */
  handoverPct: number;
}

export interface Collateral {
  id: string;
  title: string;
  kind: CollateralKind;
  url: string;
}

/** Currency a project's prices, sales and commissions are in. */
export type Currency = "USD" | "PKR";

export type MediaKind = "photo" | "floor_plan" | "map";

/** A project image in the public "dist-media" bucket. */
export interface ProjectMedia {
  id: string;
  kind: MediaKind;
  caption: string;
  /** Storage path, projects/<project id>/<file>. */
  path: string;
  /** Public link to the image. */
  url: string;
  sort: number;
  /** Built-in image (require() id) shown until real photos are uploaded. */
  asset?: number;
  bundled?: boolean;
  /** Vertical focus (0–100) when a built-in image is cropped, e.g. 35 keeps more of the top. Default 50. */
  focusY?: number;
}

export interface Project {
  id: string;
  developerId: string;
  name: string;
  city: string;
  country: string;
  district: string;
  description: string;
  handover: string;
  /** Broker commission, % of unit price */
  commissionRate: number;
  /** Prices, sales and commissions of this project are in this currency. */
  currency: Currency;
  status: ProjectStatus;
  accentColor: string;
  amenities: string[];
  paymentPlans: PaymentPlan[];
  collateral: Collateral[];
  /** Photos, floor plans and maps in display order; the first photo is the cover. */
  media: ProjectMedia[];
  createdAt: string;
}

export interface Unit {
  id: string;
  projectId: string;
  code: string;
  tower: string;
  floor: number;
  unitType: string;
  bedrooms: number;
  areaSqm: number;
  /** Price in the project's currency (the database column is still named price_usd). */
  priceUsd: number;
  view: string;
  status: UnitStatus;
  /** When set, only this broker can see / reserve the unit (exclusive allocation). */
  allocatedBrokerId: string | null;
  holdExpiresAt: string | null;
  /** Identifier in the developer's own inventory system (API sync). */
  externalRef: string | null;
  updatedAt: string;
}

export interface Broker {
  id: string;
  /** The app account behind this broker (null if that account was deleted). */
  userId: string | null;
  agency: string;
  contactName: string;
  phone: string;
  email: string;
  city: PkCity;
  licenseNo: string;
  status: BrokerStatus;
  documentsVerified: boolean;
  appliedAt: string;
  approvedAt: string | null;
}

export interface ProjectAccess {
  projectId: string;
  brokerId: string;
  grantedAt: string;
}

export interface Lead {
  id: string;
  brokerId: string | null;
  fullName: string;
  phone: string;
  email: string;
  city: string;
  budgetUsd: number | null;
  interestProjectId: string | null;
  status: LeadStatus;
  source: LeadSource;
  /** Lead protection: no other broker may register this buyer until this date. */
  protectedUntil: string | null;
  notes: string;
  createdAt: string;
}

export interface Reservation {
  id: string;
  unitId: string;
  leadId: string;
  brokerId: string;
  paymentPlanId: string | null;
  status: ReservationStatus;
  note: string;
  decisionNote: string;
  requestedAt: string;
  decidedAt: string | null;
  holdExpiresAt: string | null;
}

export interface Sale {
  id: string;
  reservationId: string;
  unitId: string;
  projectId: string;
  leadId: string;
  brokerId: string;
  priceUsd: number;
  stage: SaleStage;
  bookedAt: string;
  soldAt: string | null;
}

export interface Commission {
  id: string;
  saleId: string;
  brokerId: string;
  ratePct: number;
  amountUsd: number;
  status: CommissionStatus;
  paidAt: string | null;
}

export type ActivityKind =
  | "project"
  | "inventory"
  | "broker"
  | "access"
  | "lead"
  | "reservation"
  | "sale"
  | "commission";

export interface ActivityEntry {
  id: string;
  at: string;
  kind: ActivityKind;
  actor: string;
  message: string;
}

/** Which dashboard the signed-in user is looking at. Only roles the user really has can be chosen. */
export type Actor =
  | { role: "admin" }
  | { role: "developer"; developerId: string }
  | { role: "broker"; brokerId: string };

export interface DeveloperMember {
  developerId: string;
  userId: string;
}

/** Everything the signed-in user may see, loaded from Supabase (already filtered by RLS). */
export interface DistributionState {
  actor: Actor | null;
  developers: Developer[];
  members: DeveloperMember[];
  developerKyc: DeveloperKyc[];
  projects: Project[];
  /** False until the project media migration has been run (or while uploaded images cannot be loaded). */
  mediaReady: boolean;
  units: Unit[];
  brokers: Broker[];
  access: ProjectAccess[];
  leads: Lead[];
  reservations: Reservation[];
  sales: Sale[];
  commissions: Commission[];
  activity: ActivityEntry[];
}

export const EMPTY_STATE: DistributionState = {
  actor: null, developers: [], members: [], developerKyc: [], projects: [], mediaReady: false, units: [], brokers: [], access: [],
  leads: [], reservations: [], sales: [], commissions: [], activity: [],
};

export type RunResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string };
