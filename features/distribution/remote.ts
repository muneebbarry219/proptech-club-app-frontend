// ─────────────────────────────────────────────────────────────
// Supabase access for the distribution platform.
// Tables and functions: supabase/migrations/20261209000000_distribution_platform.sql
// and 20261210000000_developer_verification.sql.
// Reads come back already filtered by RLS for the signed-in user.
// Multi-row business actions call SECURITY DEFINER functions (rpc).
// ─────────────────────────────────────────────────────────────
import type { InventoryRow } from "./csv";
import {
  checkBrokerApplication, checkDeveloperApplication, checkLead, checkPlan, checkProject, hasOpenReservation,
  type BrokerApplication, type DeveloperApplication, type ImportSummary, type LeadInput, type PlanInput, type ProjectInput,
} from "./logic";
import type {
  ActivityEntry, Broker, BrokerStatus, Collateral, CollateralKind, Commission, Developer, DeveloperKyc, DeveloperMember,
  DeveloperStatus, DistributionState, Lead, LeadStatus, MediaKind, PaymentPlan, Project, ProjectAccess, ProjectMedia, Reservation,
  Sale, Unit, UnitStatus,
} from "./types";
import { SUPABASE_URL } from "../../constants/supabase";
import { bundledMediaFor } from "./bundledMedia";

export type ApiFetch = (path: string, options?: RequestInit) => Promise<Response>;

/** Who the signed-in user is on the platform. */
export interface Me {
  userId: string;
  isAdmin: boolean;
  developerIds: string[];
  /** Broker record of this user in any status (pending, approved, …). */
  brokerId: string | null;
}

const PAGE = 1000;
const MAX_IMPORT_ROWS = 5000;
const ACCENTS = ["#0E7C86", "#8A4B2A", "#3559A8", "#5B6B2E", "#7A3E8E", "#B0452F"];

// ── HTTP ──────────────────────────────────────────────────────

function friendlyError(status: number, body: any): string {
  const msg: string = body?.message ?? body?.error_description ?? body?.msg ?? body?.error ?? "";
  if (status === 401) return "Your session has expired. Please sign in again.";
  if (/bucket not found/i.test(msg)) return "Document upload is not set up yet. Run the developer documents SQL in Supabase.";
  if (/payload too large|exceeded the maximum allowed size/i.test(msg)) return "The file is larger than 10 MB.";
  if (/mime type .* is not supported/i.test(msg)) return "Choose a PDF, JPG, PNG or WEBP file.";
  if (body?.code === "PGRST205" || body?.code === "42P01" || /could not find the (table|function)/i.test(msg)) {
    return "The distribution database is not set up yet. Run the distribution migration in Supabase.";
  }
  if (body?.code === "42501" || /row-level security|permission denied/i.test(msg)) return "You don't have permission to do this.";
  if (body?.code === "23505") return "This record already exists.";
  if (body?.code === "23514") return "Some values are not allowed. Please check the form.";
  return msg || `Request failed (${status}).`;
}

async function call<T>(apiFetch: ApiFetch, path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(path, init);
  } catch {
    throw new Error("Network error. Please check your internet connection.");
  }
  const text = await res.text();
  let body: any = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = { message: text }; }
  }
  if (!res.ok) throw new Error(friendlyError(res.status, body));
  return body as T;
}

/** Reads every row of a query, 1000 at a time (Supabase caps a single response). */
async function fetchAll<T>(apiFetch: ApiFetch, path: string): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let offset = 0; ; offset += PAGE) {
    const rows = await call<T[]>(apiFetch, `${path}${sep}limit=${PAGE}&offset=${offset}`);
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

const eq = (v: string) => `eq.${encodeURIComponent(v)}`;
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

// ── Row mapping (snake_case database → app types) ─────────────

const toPlan = (r: any): PaymentPlan => ({
  id: r.id, name: r.name, downPaymentPct: num(r.down_payment_pct), installmentPct: num(r.installment_pct),
  installmentCount: num(r.installment_count), installmentFrequency: r.installment_frequency, handoverPct: num(r.handover_pct),
});
const toCollateral = (r: any): Collateral => ({ id: r.id, title: r.title, kind: r.kind as CollateralKind, url: r.url });
const byCreated = (a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at));

export const MEDIA_BUCKET = "dist-media";
/** Public link to an image in the project media bucket. */
export const mediaUrl = (path: string) =>
  `${SUPABASE_URL}/storage/v1/object/public/${MEDIA_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
const toMedia = (r: any): ProjectMedia => ({
  id: r.id, kind: r.kind as MediaKind, caption: r.caption ?? "", path: r.path, url: mediaUrl(r.path), sort: num(r.sort),
});
/** "03-Tower_A.jpg" → "Tower A". Camera names like "IMG_2041" give an empty caption. */
export function captionFromFileName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/^\s*\d+\s+/, "").replace(/\s+/g, " ").trim();
  return /^(img|dsc|image|photo|screenshot|whatsapp image)\b/i.test(base) || /^\d+$/.test(base) ? "" : base;
}
const byMediaOrder = (a: any, b: any) => num(a.sort) - num(b.sort) || byCreated(a, b);

const toProject = (r: any): Project => ({
  id: r.id, developerId: r.developer_id, name: r.name, city: r.city, country: r.country, district: r.district,
  description: r.description, handover: r.handover, commissionRate: num(r.commission_rate), status: r.status,
  currency: r.currency === "PKR" ? "PKR" : "USD",
  accentColor: r.accent_color, amenities: r.amenities ?? [],
  paymentPlans: [...(r.dist_payment_plans ?? [])].sort(byCreated).map(toPlan),
  collateral: [...(r.dist_collateral ?? [])].sort(byCreated).map(toCollateral),
  // Uploaded images win; until there are any, the brochure images built into the app are shown.
  media: r.media?.length ? [...r.media].sort(byMediaOrder).map(toMedia) : bundledMediaFor(r.name ?? ""),
  createdAt: r.created_at,
});
const toUnit = (r: any): Unit => ({
  id: r.id, projectId: r.project_id, code: r.code, tower: r.tower, floor: num(r.floor), unitType: r.unit_type,
  bedrooms: num(r.bedrooms), areaSqm: num(r.area_sqm), priceUsd: num(r.price_usd), view: r.view, status: r.status,
  allocatedBrokerId: r.allocated_broker_id, holdExpiresAt: r.hold_expires_at, externalRef: r.external_ref, updatedAt: r.updated_at,
});
const toBroker = (r: any): Broker => ({
  id: r.id, userId: r.user_id ?? null, agency: r.agency, contactName: r.contact_name, phone: r.phone, email: r.email, city: r.city,
  licenseNo: r.license_no, status: r.status, documentsVerified: r.documents_verified, appliedAt: r.applied_at, approvedAt: r.approved_at,
});
const toLead = (r: any): Lead => ({
  id: r.id, brokerId: r.broker_id, fullName: r.full_name, phone: r.phone, email: r.email, city: r.city,
  budgetUsd: numOrNull(r.budget_usd), interestProjectId: r.interest_project_id, status: r.status, source: r.source,
  protectedUntil: r.protected_until, notes: r.notes, createdAt: r.created_at,
});
const toReservation = (r: any): Reservation => ({
  id: r.id, unitId: r.unit_id, leadId: r.lead_id, brokerId: r.broker_id, paymentPlanId: r.payment_plan_id, status: r.status,
  note: r.note, decisionNote: r.decision_note, requestedAt: r.requested_at, decidedAt: r.decided_at, holdExpiresAt: r.hold_expires_at,
});
const toSale = (r: any): Sale => ({
  id: r.id, reservationId: r.reservation_id, unitId: r.unit_id, projectId: r.project_id, leadId: r.lead_id,
  brokerId: r.broker_id, priceUsd: num(r.price_usd), stage: r.stage, bookedAt: r.booked_at, soldAt: r.sold_at,
});
const toCommission = (r: any): Commission => ({
  id: r.id, saleId: r.sale_id, brokerId: r.broker_id, ratePct: num(r.rate_pct), amountUsd: num(r.amount_usd),
  status: r.status, paidAt: r.paid_at,
});

const toDeveloper = (d: any): Developer => ({
  id: d.id, name: d.name, country: d.country, city: d.city, tagline: d.tagline, website: d.website ?? "",
  status: (d.status ?? "approved") as DeveloperStatus, documentsVerified: d.documents_verified ?? true,
  createdBy: d.created_by ?? null, appliedAt: d.applied_at ?? d.created_at, approvedAt: d.approved_at ?? null,
});

const toKyc = (k: any): DeveloperKyc => ({
  developerId: k.developer_id, contactName: k.contact_name, designation: k.designation, phone: k.phone, email: k.email,
  licenseNo: k.license_no, address: k.address, ntnPath: k.ntn_path ?? "", cnicPath: k.cnic_path ?? "", reviewNote: k.review_note,
});

// ── Load ──────────────────────────────────────────────────────

export async function loadState(apiFetch: ApiFetch, userId: string): Promise<{ data: Omit<DistributionState, "actor">; me: Me }> {
  // Release expired 72h holds first so everyone sees current availability.
  await call(apiFetch, "/rpc/dist_expire_holds", { method: "POST", body: "{}" });

  const [admins, members, developers, kyc, projects, units, brokers, access, leads, reservations, sales, commissions, activity, media] =
    await Promise.all([
      call<any[]>(apiFetch, "/dist_admins?select=user_id"),
      call<any[]>(apiFetch, "/dist_developer_members?select=developer_id,user_id"),
      call<any[]>(apiFetch, "/dist_developers?select=*&order=name"),
      // Optional until the developer-verification migration has been run.
      call<any[]>(apiFetch, "/dist_developer_kyc?select=*").catch(() => [] as any[]),
      fetchAll<any>(apiFetch, "/dist_projects?select=*,dist_payment_plans(*),dist_collateral(*)&order=created_at.desc"),
      fetchAll<any>(apiFetch, "/dist_units?select=*&order=code"),
      fetchAll<any>(apiFetch, "/dist_brokers?select=*&order=applied_at.desc"),
      fetchAll<any>(apiFetch, "/dist_project_access?select=*"),
      fetchAll<any>(apiFetch, "/dist_leads?select=*&order=created_at.desc"),
      fetchAll<any>(apiFetch, "/dist_reservations?select=*&order=requested_at.desc"),
      fetchAll<any>(apiFetch, "/dist_sales?select=*&order=booked_at.desc"),
      fetchAll<any>(apiFetch, "/dist_commissions?select=*"),
      call<any[]>(apiFetch, "/dist_activity?select=*&order=at.desc&limit=50"),
      // Optional until the project media migration has been run. null (not "no images") when it cannot be read.
      fetchAll<any>(apiFetch, "/dist_project_media?select=*&order=id").catch(() => null),
    ]);
  const mediaByProject = new Map<string, any[]>();
  for (const m of media ?? []) mediaByProject.set(m.project_id, [...(mediaByProject.get(m.project_id) ?? []), m]);

  const memberRows: DeveloperMember[] = members.map((m) => ({ developerId: m.developer_id, userId: m.user_id }));
  const brokerRows = brokers.map(toBroker);
  const devById = new Map(developers.map((d: any) => [d.id, d.name as string]));
  const adminIds = new Set(admins.map((a) => a.user_id as string));
  const agencyByUser = new Map(brokers.filter((b: any) => b.user_id).map((b: any) => [b.user_id as string, b.agency as string]));
  const devByUser = new Map(memberRows.map((m) => [m.userId, devById.get(m.developerId) ?? "Developer"]));

  const me: Me = {
    userId,
    isAdmin: adminIds.has(userId),
    developerIds: memberRows.filter((m) => m.userId === userId).map((m) => m.developerId),
    brokerId: brokers.find((b: any) => b.user_id === userId)?.id ?? null,
  };

  const activityRows: ActivityEntry[] = activity.map((a: any) => ({
    id: String(a.id), at: a.at, kind: a.kind, message: a.message,
    actor: !a.actor_id ? "System"
      : adminIds.has(a.actor_id) ? "LandTrack"
      : agencyByUser.get(a.actor_id) ?? devByUser.get(a.actor_id) ?? "",
  }));

  return {
    me,
    data: {
      developers: developers.map(toDeveloper),
      members: memberRows,
      developerKyc: kyc.map(toKyc),
      projects: projects.map((p: any) => toProject({ ...p, media: mediaByProject.get(p.id) ?? [] })),
      mediaReady: media !== null,
      units: units.map(toUnit),
      brokers: brokerRows,
      access: access.map((a: any): ProjectAccess => ({ projectId: a.project_id, brokerId: a.broker_id, grantedAt: a.granted_at })),
      leads: leads.map(toLead),
      reservations: reservations.map(toReservation),
      sales: sales.map(toSale),
      commissions: commissions.map(toCommission),
      activity: activityRows,
    },
  };
}

// ── Actions ───────────────────────────────────────────────────

export type DistApi = ReturnType<typeof createApi>;

/** A file chosen on the device (see documentFile.ts, imageFiles.ts and photoFile.ts). */
export type UploadFile = { name: string; mimeType: string; bytes: Uint8Array };

/** An image to add to a project. Without a caption, the file name is used. */
export type NewMedia = { kind: MediaKind; file: UploadFile; caption?: string };

const KYC_BUCKET = "dist-kyc";
const MEDIA_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** storageUrl: "<SUPABASE_URL>/storage/v1", for verification document uploads. */
export function createApi(apiFetch: ApiFetch, getState: () => DistributionState, getMe: () => Me | null, storageUrl = "") {
  const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
  const rpc = <T = null>(name: string, args: Record<string, unknown>) => call<T>(apiFetch, `/rpc/${name}`, json("POST", args));
  const insert = async (table: string, row: Record<string, unknown>) => (await call<any[]>(apiFetch, `/${table}`, json("POST", row)))[0];
  /** PATCH/DELETE that must touch at least one row; zero rows means RLS refused or the row is gone. */
  const mustChange = async (method: "PATCH" | "DELETE", path: string, row?: Record<string, unknown>) => {
    const rows = await call<any[]>(apiFetch, path, method === "PATCH" ? json("PATCH", row) : { method });
    if (!rows?.length) throw new Error("You don't have permission to change this, or it no longer exists.");
    return rows;
  };
  const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");
  /** Uploads one verification file into the user's own folder and returns its storage path. */
  const upload = async (userId: string, kind: "ntn" | "cnic", file: UploadFile) => {
    if (!storageUrl) throw new Error("Document storage is not configured.");
    const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `${userId}/${kind}-${Date.now()}.${ext}`;
    await call(apiFetch, `${storageUrl}/object/${KYC_BUCKET}/${encodePath(path)}`, {
      method: "POST",
      body: file.bytes as unknown as BodyInit,
      headers: { "Content-Type": file.mimeType, "x-upsert": "false" },
    });
    return path;
  };
  const mediaFileUrl = (path: string) => `${storageUrl}/object/${MEDIA_BUCKET}/${encodePath(path)}`;
  /** Best effort: a leftover file is harmless, so a failed clean-up must not hide the real result. */
  const deleteMediaFiles = (paths: string[]) =>
    Promise.all(paths.map((path) => call(apiFetch, mediaFileUrl(path), { method: "DELETE" }).catch(() => null)));
  const fail = (message: string | null) => {
    if (message) throw new Error(message);
  };

  return {
    // Projects
    async createProject(developerId: string, input: ProjectInput): Promise<Project> {
      fail(checkProject(input));
      const count = getState().projects.length;
      const row = await insert("dist_projects", {
        developer_id: developerId, name: input.name.trim(), city: input.city, country: input.country, district: input.district,
        description: input.description, handover: input.handover, commission_rate: input.commissionRate, status: input.status,
        amenities: input.amenities, accent_color: ACCENTS[count % ACCENTS.length],
        // Sent only when not USD, so creating projects still works before the currency migration is run.
        ...(input.currency && input.currency !== "USD" ? { currency: input.currency } : {}),
      });
      await insert("dist_payment_plans", {
        project_id: row.id, name: "20/80 Handover", down_payment_pct: 20, installment_pct: 0, installment_count: 0,
        installment_frequency: "monthly", handover_pct: 80,
      });
      return toProject(row);
    },

    async updateProject(projectId: string, input: Partial<ProjectInput>) {
      fail(checkProject(input));
      const map: Record<string, string> = {
        name: "name", city: "city", country: "country", district: "district", description: "description",
        handover: "handover", commissionRate: "commission_rate", status: "status", amenities: "amenities", currency: "currency",
      };
      const patch: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(input)) if (value !== undefined && map[key]) patch[map[key]] = key === "name" ? String(value).trim() : value;
      await mustChange("PATCH", `/dist_projects?id=${eq(projectId)}`, patch);
    },

    async savePaymentPlan(projectId: string, plan: PlanInput) {
      fail(checkPlan(plan));
      const row = {
        name: plan.name.trim(), down_payment_pct: plan.downPaymentPct, installment_pct: plan.installmentPct,
        installment_count: plan.installmentCount, installment_frequency: plan.installmentFrequency, handover_pct: plan.handoverPct,
      };
      if (plan.id) await mustChange("PATCH", `/dist_payment_plans?id=${eq(plan.id)}`, row);
      else await insert("dist_payment_plans", { ...row, project_id: projectId });
    },

    async removePaymentPlan(projectId: string, planId: string) {
      const project = getState().projects.find((p) => p.id === projectId);
      if (project && project.paymentPlans.length <= 1) throw new Error("A project needs at least one payment plan.");
      await mustChange("DELETE", `/dist_payment_plans?id=${eq(planId)}`);
    },

    /**
     * Admin: delete a project with its units, plans, material and broker access.
     * Projects with reservations or sales keep their history and can only be archived.
     */
    async deleteProject(projectId: string) {
      const state = getState();
      const unitIds = new Set(state.units.filter((u) => u.projectId === projectId).map((u) => u.id));
      const hasHistory =
        state.sales.some((s) => s.projectId === projectId) || state.reservations.some((r) => unitIds.has(r.unitId));
      if (hasHistory) {
        throw new Error("This project has reservations or sales, so it can't be deleted. Archive it instead to hide it from brokers.");
      }
      try {
        await mustChange("DELETE", `/dist_projects?id=${eq(projectId)}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/foreign key|violates/i.test(msg)) {
          throw new Error("This project has reservations or sales, so it can't be deleted. Archive it instead to hide it from brokers.");
        }
        if (/permission|no longer exists/i.test(msg)) throw new Error("Only LandTrack admins can delete projects.");
        throw e;
      }
    },

    /** Admin: delete a developer company that has no projects (its KYC and linked accounts go with it). */
    async deleteDeveloper(developerId: string) {
      if (getState().projects.some((p) => p.developerId === developerId)) {
        throw new Error("Delete or archive this company's projects first.");
      }
      try {
        await mustChange("DELETE", `/dist_developers?id=${eq(developerId)}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/foreign key|violates/i.test(msg)) throw new Error("This company still has records linked to it, so it can't be deleted. Suspend it instead.");
        if (/permission|no longer exists/i.test(msg)) throw new Error("Only LandTrack admins can delete companies.");
        throw e;
      }
    },

    async addCollateral(projectId: string, input: Omit<Collateral, "id">) {
      if (!input.title.trim()) throw new Error("Title is required.");
      if (!/^https:\/\/\S+$/i.test(input.url.trim())) throw new Error("Enter a full link starting with https://");
      await insert("dist_collateral", { project_id: projectId, title: input.title.trim(), kind: input.kind, url: input.url.trim() });
    },

    async removeCollateral(_projectId: string, collateralId: string) {
      await mustChange("DELETE", `/dist_collateral?id=${eq(collateralId)}`);
    },

    // Project media (photos, floor plans, maps)
    /**
     * Uploads every image, then saves them in one insert: either all are added or none is.
     * A caption defaults to the file name.
     */
    async addProjectMedia(projectId: string, items: NewMedia[]) {
      if (!storageUrl) throw new Error("Photo storage is not configured.");
      if (!items.length) return;
      const existing = getState().projects.find((p) => p.id === projectId)?.media.filter((m) => !m.bundled) ?? [];
      const uploaded: string[] = [];
      const rows: Record<string, unknown>[] = [];
      try {
        for (const { kind, file, caption } of items) {
          const ext = MEDIA_EXT[file.mimeType];
          if (!ext) throw new Error(`${file.name}: choose JPG, PNG or WEBP images.`);
          const path = `projects/${projectId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
          try {
            await call(apiFetch, mediaFileUrl(path), {
              method: "POST",
              body: file.bytes as unknown as BodyInit,
              headers: { "Content-Type": file.mimeType, "Cache-Control": "max-age=31536000", "x-upsert": "false" },
            });
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (/not set up|bucket/i.test(msg)) throw new Error("Photo upload is not set up yet. Run the project media SQL in Supabase.");
            throw e;
          }
          uploaded.push(path);
          const last = Math.max(0, ...existing.filter((m) => m.kind === kind).map((m) => m.sort));
          const sort = last + 10 * (rows.filter((r) => r.kind === kind).length + 1);
          rows.push({ project_id: projectId, kind, caption: (caption ?? captionFromFileName(file.name)).trim(), path, sort });
        }
        await call(apiFetch, "/dist_project_media", json("POST", rows));
      } catch (e) {
        await deleteMediaFiles(uploaded);
        throw e;
      }
    },

    async updateProjectMedia(mediaId: string, patch: { caption?: string; kind?: MediaKind }) {
      const row: Record<string, unknown> = {};
      if (patch.caption !== undefined) row.caption = patch.caption.trim();
      if (patch.kind !== undefined) row.kind = patch.kind;
      await mustChange("PATCH", `/dist_project_media?id=${eq(mediaId)}`, row);
    },

    /** Moves an image to the front of its group; for a photo this makes it the cover. */
    async moveProjectMediaFirst(projectId: string, mediaId: string) {
      const project = getState().projects.find((p) => p.id === projectId);
      const item = project?.media.find((m) => m.id === mediaId);
      if (!project || !item) throw new Error("Image not found.");
      const first = Math.min(...project.media.filter((m) => m.kind === item.kind).map((m) => m.sort));
      await mustChange("PATCH", `/dist_project_media?id=${eq(mediaId)}`, { sort: first - 10 });
    },

    async removeProjectMedia(mediaId: string) {
      const rows = await mustChange("DELETE", `/dist_project_media?id=${eq(mediaId)}`);
      const path = rows[0]?.path as string | undefined;
      if (path && storageUrl) await deleteMediaFiles([path]);
    },

    // Inventory
    async importInventory(projectId: string, rows: InventoryRow[], source: "upload" | "api"): Promise<ImportSummary> {
      if (!rows.length) throw new Error("No valid rows to import.");
      if (rows.length > MAX_IMPORT_ROWS) throw new Error(`At most ${MAX_IMPORT_ROWS} units per upload. Split the sheet and upload in parts.`);
      return rpc<ImportSummary>("dist_import_inventory", {
        p_project_id: projectId,
        p_source: source,
        p_rows: rows.map((r) => ({
          code: r.code, tower: r.tower, floor: r.floor, unit_type: r.unitType, bedrooms: r.bedrooms, area_sqm: r.areaSqm,
          price_usd: r.priceUsd, view: r.view, status: r.status, external_ref: r.externalRef,
        })),
      });
    },

    async updateUnit(unitId: string, patch: { priceUsd?: number; status?: UnitStatus; allocatedBrokerId?: string | null }) {
      const state = getState();
      if (patch.priceUsd !== undefined && !(patch.priceUsd > 0)) throw new Error("Price must be a positive amount.");
      const unit = state.units.find((u) => u.id === unitId);
      if (unit && patch.status && patch.status !== unit.status && hasOpenReservation(state, unitId)) {
        throw new Error("This unit has an open reservation or sale. Decide the reservation first.");
      }
      const row: Record<string, unknown> = {};
      if (patch.priceUsd !== undefined) row.price_usd = patch.priceUsd;
      if (patch.status !== undefined) row.status = patch.status;
      if (patch.allocatedBrokerId !== undefined) row.allocated_broker_id = patch.allocatedBrokerId;
      await mustChange("PATCH", `/dist_units?id=${eq(unitId)}`, row);
    },

    // Brokers & access
    async registerBroker(input: BrokerApplication): Promise<Broker> {
      fail(checkBrokerApplication(input));
      const me = getMe();
      if (!me) throw new Error("Please sign in first.");
      if (me.developerIds.length) throw new Error("This account is registered as a developer, so it cannot apply as a broker.");
      if (me.brokerId) {
        // Brokers who signed up in the app are added automatically as pending;
        // they complete or correct that application here.
        const own = getState().brokers.find((b) => b.id === me.brokerId);
        if (!own || (own.status !== "pending" && own.status !== "rejected")) {
          throw new Error("You have already applied as a broker.");
        }
        await rpc("dist_update_my_broker_application", {
          p_agency: input.agency.trim(), p_contact_name: input.contactName.trim(), p_phone: input.phone.trim(),
          p_email: input.email.trim(), p_city: input.city, p_license_no: input.licenseNo.trim(),
        });
        return { ...own, agency: input.agency.trim(), status: "pending" };
      }
      const row = await insert("dist_brokers", {
        user_id: me.userId, agency: input.agency.trim(), contact_name: input.contactName.trim(), phone: input.phone.trim(),
        email: input.email.trim(), city: input.city, license_no: input.licenseNo.trim(),
      });
      return toBroker(row);
    },

    /** Admin: verify and approve every pending broker, or only the ones listed. Returns how many. */
    async approvePendingBrokers(brokerIds?: string[]): Promise<number> {
      const n = await rpc<number>("dist_approve_pending_brokers", { p_broker_ids: brokerIds?.length ? brokerIds : null });
      return Number(n) || 0;
    },

    async setBrokerVerification(brokerId: string, documentsVerified: boolean) {
      await mustChange("PATCH", `/dist_brokers?id=${eq(brokerId)}`, { documents_verified: documentsVerified });
    },

    /**
     * Admin: add a broker directly. It is approved straight away (LandTrack has checked them).
     * userId links an app account so the broker can sign in; it can also be linked later.
     */
    async createBroker(input: BrokerApplication, userId: string | null): Promise<Broker> {
      fail(checkBrokerApplication(input));
      const me = getMe();
      if (!me?.isAdmin) throw new Error("Only LandTrack admins can add brokers.");
      const state = getState();
      if (userId) {
        const taken = state.brokers.find((b) => b.userId === userId);
        if (taken) throw new Error(`This account is already the broker ${taken.agency}.`);
        if (state.members.some((m) => m.userId === userId)) throw new Error("This account belongs to a developer company, so it cannot be a broker.");
      }
      const row = await insert("dist_brokers", {
        user_id: userId, agency: input.agency.trim(), contact_name: input.contactName.trim(), phone: input.phone.trim(),
        email: input.email.trim(), city: input.city, license_no: input.licenseNo.trim(),
        status: "approved", documents_verified: true, approved_at: new Date().toISOString(), approved_by: me.userId,
      });
      return toBroker(row);
    },

    /** Admin: connect an app account to a broker that was added without one. */
    async linkBrokerAccount(brokerId: string, userId: string) {
      const state = getState();
      const taken = state.brokers.find((b) => b.userId === userId);
      if (taken) throw new Error(`This account is already the broker ${taken.agency}.`);
      if (state.members.some((m) => m.userId === userId)) throw new Error("This account belongs to a developer company, so it cannot be a broker.");
      await mustChange("PATCH", `/dist_brokers?id=${eq(brokerId)}`, { user_id: userId });
    },

    /** Admin: delete a pending/rejected broker application with no deals, so the account can register again. */
    removeBrokerApplication: (brokerId: string) => rpc("dist_remove_broker_application", { p_broker_id: brokerId }),

    async setBrokerStatus(brokerId: string, status: BrokerStatus) {
      const broker = getState().brokers.find((b) => b.id === brokerId);
      if (status === "approved" && broker && !broker.documentsVerified) throw new Error("Verify the broker's documents before approving.");
      await mustChange("PATCH", `/dist_brokers?id=${eq(brokerId)}`, { status });
    },

    async grantAccess(brokerId: string, projectId: string) {
      const state = getState();
      if (state.access.some((a) => a.brokerId === brokerId && a.projectId === projectId)) return;
      const broker = state.brokers.find((b) => b.id === brokerId);
      if (broker && broker.status !== "approved") throw new Error(`${broker.agency} must be approved before getting project access.`);
      await insert("dist_project_access", { project_id: projectId, broker_id: brokerId });
    },

    async revokeAccess(brokerId: string, projectId: string) {
      const state = getState();
      const open = state.reservations.some(
        (r) => r.brokerId === brokerId && r.status === "requested" && state.units.find((u) => u.id === r.unitId)?.projectId === projectId,
      );
      if (open) throw new Error("This broker has open reservation requests on this project. Decide them first.");
      await mustChange("DELETE", `/dist_project_access?project_id=${eq(projectId)}&broker_id=${eq(brokerId)}`);
      // Exclusive allocations to this broker go back to all brokers with access.
      await call(apiFetch, `/dist_units?project_id=${eq(projectId)}&allocated_broker_id=${eq(brokerId)}`, json("PATCH", { allocated_broker_id: null }));
    },

    // Developer companies
    /** Self-registration. Creates the company as pending, or resubmits a pending / rejected one. */
    /**
     * Uploads any newly chosen NTN / CNIC file, then saves the application.
     * A document already uploaded earlier is kept unless a new file is chosen.
     */
    async registerDeveloper(
      input: DeveloperApplication,
      files: { ntn: UploadFile | null; cnic: UploadFile | null } = { ntn: null, cnic: null },
    ): Promise<string> {
      fail(checkDeveloperApplication(input));
      const me = getMe();
      if (!me) throw new Error("Please sign in first.");
      if (me.brokerId) throw new Error("This account is registered as a broker, so it cannot register a developer company.");
      const own = getState().developers.find((d) => d.createdBy === me.userId);
      const kyc = own ? getState().developerKyc.find((k) => k.developerId === own.id) : undefined;
      if (!files.ntn && !kyc?.ntnPath) throw new Error("Upload your NTN certificate.");
      if (!files.cnic && !kyc?.cnicPath) throw new Error("Upload your CNIC.");

      const ntnPath = files.ntn ? await upload(me.userId, "ntn", files.ntn) : kyc!.ntnPath;
      const cnicPath = files.cnic ? await upload(me.userId, "cnic", files.cnic) : kyc!.cnicPath;
      const id = await rpc<string>("dist_register_developer", {
        p_name: input.name, p_country: input.country, p_city: input.city, p_tagline: input.tagline, p_website: input.website,
        p_contact_name: input.contactName, p_designation: input.designation, p_phone: input.phone, p_email: input.email,
        p_license_no: input.licenseNo, p_address: input.address, p_documents_url: "",
      });
      await rpc("dist_set_developer_documents", { p_ntn_path: ntnPath, p_cnic_path: cnicPath });
      return id;
    },

    /** Admin / owner: a short-lived link to view an uploaded document. */
    async documentLink(path: string): Promise<string> {
      if (!storageUrl) throw new Error("Document storage is not configured.");
      const out = await call<{ signedURL: string }>(apiFetch, `${storageUrl}/object/sign/${KYC_BUCKET}/${encodePath(path)}`, json("POST", { expiresIn: 600 }));
      return `${storageUrl}${out.signedURL}`;
    },

    async setDeveloperVerification(developerId: string, documentsVerified: boolean) {
      await mustChange("PATCH", `/dist_developers?id=${eq(developerId)}`, { documents_verified: documentsVerified });
    },

    /** Admin: approve, reject, suspend or reinstate a company. The note is shown to the developer. */
    async reviewDeveloper(developerId: string, status: DeveloperStatus, note = "") {
      const developer = getState().developers.find((d) => d.id === developerId);
      if (status === "approved" && developer && !developer.documentsVerified) throw new Error("Verify the developer's documents before approving.");
      await rpc("dist_review_developer", { p_developer_id: developerId, p_status: status, p_note: note });
    },

    /** Admin: delete a pending/rejected developer application with no projects, so the account can register again. */
    removeDeveloperApplication: (developerId: string) => rpc("dist_remove_developer_application", { p_developer_id: developerId }),

    /** Admin: add a company directly. It is approved straight away. */
    async createDeveloper(input: { name: string; country: string; city: string; tagline: string }) {
      if (!input.name.trim()) throw new Error("Company name is required.");
      await insert("dist_developers", {
        name: input.name.trim(), country: input.country.trim(), city: input.city.trim(), tagline: input.tagline.trim(),
        status: "approved", documents_verified: true,
      });
    },

    async addDeveloperMember(developerId: string, userId: string) {
      const state = getState();
      if (state.members.some((m) => m.developerId === developerId && m.userId === userId)) return;
      const broker = state.brokers.find((b) => b.userId === userId);
      if (broker) throw new Error(`This account is the broker ${broker.agency}. A broker account cannot manage a developer company.`);
      await insert("dist_developer_members", { developer_id: developerId, user_id: userId });
    },

    async removeDeveloperMember(developerId: string, userId: string) {
      await mustChange("DELETE", `/dist_developer_members?developer_id=${eq(developerId)}&user_id=${eq(userId)}`);
    },

    // Leads (lead protection is enforced by dist_register_lead)
    async registerLead(input: LeadInput): Promise<string> {
      fail(checkLead(input));
      return rpc<string>("dist_register_lead", {
        p_full_name: input.fullName, p_phone: input.phone, p_email: input.email, p_city: input.city,
        p_budget_usd: input.budgetUsd, p_interest_project_id: input.interestProjectId, p_notes: input.notes,
      });
    },
    assignLead: (leadId: string, brokerId: string) => rpc("dist_assign_lead", { p_lead_id: leadId, p_broker_id: brokerId }),
    setLeadStatus: (leadId: string, status: LeadStatus) => rpc("dist_set_lead_status", { p_lead_id: leadId, p_status: status }),

    // Reservations, sales, commission
    requestReservation: (input: { unitId: string; leadId: string; paymentPlanId: string | null; note: string }) =>
      rpc<string>("dist_request_reservation", {
        p_unit_id: input.unitId, p_lead_id: input.leadId, p_payment_plan_id: input.paymentPlanId, p_note: input.note,
      }),
    cancelReservation: (reservationId: string) => rpc("dist_cancel_reservation", { p_reservation_id: reservationId }),
    decideReservation: (reservationId: string, approve: boolean, note = "") =>
      rpc("dist_decide_reservation", { p_reservation_id: reservationId, p_approve: approve, p_note: note }),
    confirmSale: (saleId: string) => rpc("dist_confirm_sale", { p_sale_id: saleId }),
    cancelSale: (saleId: string) => rpc("dist_cancel_sale", { p_sale_id: saleId }),
    markCommissionPaid: (commissionId: string) => rpc("dist_mark_commission_paid", { p_commission_id: commissionId }),
  };
}
