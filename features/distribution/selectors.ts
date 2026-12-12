import { toUsd } from "./format";
import { brokerCanSeeUnit, brokerHasProjectAccess } from "./logic";
import type { Broker, Currency, DistributionState, Project, Unit, UnitStatus } from "./types";

/** Looks up a project's currency (USD when unknown). */
export function currencyOf(state: DistributionState): (projectId: string | null | undefined) => Currency {
  const map = new Map(state.projects.map((p) => [p.id, p.currency]));
  return (projectId) => (projectId ? map.get(projectId) : undefined) ?? "USD";
}

export interface InventorySummary {
  total: number;
  byStatus: Record<UnitStatus, number>;
  availableValueUsd: number;
  soldValueUsd: number;
}

/**
 * Unit counts and values. Values are in the units' own currency, so pass one
 * project's units, or a `valueOf` that converts (e.g. to USD) when mixing projects.
 */
export function inventorySummary(units: Unit[], valueOf: (u: Unit) => number = (u) => u.priceUsd): InventorySummary {
  const byStatus: Record<UnitStatus, number> = { available: 0, blocked: 0, reserved: 0, sold: 0 };
  let availableValueUsd = 0;
  let soldValueUsd = 0;
  for (const u of units) {
    byStatus[u.status] += 1;
    if (u.status === "available") availableValueUsd += valueOf(u);
    if (u.status === "sold") soldValueUsd += valueOf(u);
  }
  return { total: units.length, byStatus, availableValueUsd, soldValueUsd };
}

export function projectUnits(state: DistributionState, projectId: string) {
  return state.units
    .filter((u) => u.projectId === projectId)
    .sort((a, b) => a.tower.localeCompare(b.tower) || a.floor - b.floor || a.code.localeCompare(b.code));
}

export function developerProjects(state: DistributionState, developerId: string) {
  return state.projects.filter((p) => p.developerId === developerId);
}

export function brokerProjects(state: DistributionState, brokerId: string): Project[] {
  return state.projects.filter((p) => brokerHasProjectAccess(state, brokerId, p.id));
}

export function brokerUnits(state: DistributionState, brokerId: string, projectId: string) {
  return projectUnits(state, projectId).filter((u) => brokerCanSeeUnit(state, brokerId, u));
}

export interface BrokerPerformance {
  broker: Broker;
  projects: number;
  leads: number;
  activeLeads: number;
  reservationsRequested: number;
  booked: number;
  sold: number;
  salesValueUsd: number;
  commissionPendingUsd: number;
  commissionEarnedUsd: number;
  commissionPaidUsd: number;
  conversionPct: number;
}

/** Performance for each broker; optionally limited to one developer's projects. Money is in USD (PKR converted). */
export function brokerPerformance(state: DistributionState, developerId?: string): BrokerPerformance[] {
  const projectIds = new Set(
    state.projects.filter((p) => !developerId || p.developerId === developerId).map((p) => p.id),
  );
  const unitProject = new Map(state.units.map((u) => [u.id, u.projectId]));
  const cur = currencyOf(state);
  const saleProject = new Map(state.sales.map((s) => [s.id, s.projectId]));

  return state.brokers
    .filter((b) => b.status !== "rejected")
    .map((broker) => {
      const leads = state.leads.filter(
        (l) => l.brokerId === broker.id && (!developerId || (l.interestProjectId && projectIds.has(l.interestProjectId))),
      );
      const reservations = state.reservations.filter(
        (r) => r.brokerId === broker.id && projectIds.has(unitProject.get(r.unitId) ?? ""),
      );
      const sales = state.sales.filter((s) => s.brokerId === broker.id && projectIds.has(s.projectId) && s.stage !== "cancelled");
      const saleIds = new Set(sales.map((s) => s.id));
      const commissions = state.commissions.filter((c) => saleIds.has(c.saleId));
      const sum = (status: string) =>
        commissions.filter((c) => c.status === status).reduce((t, c) => t + toUsd(c.amountUsd, cur(saleProject.get(c.saleId))), 0);
      const sold = sales.filter((s) => s.stage === "sold").length;
      return {
        broker,
        projects: state.access.filter((a) => a.brokerId === broker.id && projectIds.has(a.projectId)).length,
        leads: leads.length,
        activeLeads: leads.filter((l) => !["won", "lost"].includes(l.status)).length,
        reservationsRequested: reservations.length,
        booked: sales.filter((s) => s.stage === "booked").length,
        sold,
        salesValueUsd: sales.reduce((t, s) => t + toUsd(s.priceUsd, cur(s.projectId)), 0),
        commissionPendingUsd: sum("pending"),
        commissionEarnedUsd: sum("earned"),
        commissionPaidUsd: sum("paid"),
        conversionPct: leads.length ? (sales.length / leads.length) * 100 : 0,
      };
    })
    .sort((a, b) => b.salesValueUsd - a.salesValueUsd || b.leads - a.leads);
}

export interface CityRow {
  city: string;
  brokers: number;
  leads: number;
  reservations: number;
  sales: number;
  salesValueUsd: number;
}

/** City-wise reporting, by the broker's (and for unassigned leads, the buyer's) city in Pakistan. */
export function cityReport(state: DistributionState): CityRow[] {
  const rows = new Map<string, CityRow>();
  const row = (city: string) => {
    if (!rows.has(city)) rows.set(city, { city, brokers: 0, leads: 0, reservations: 0, sales: 0, salesValueUsd: 0 });
    return rows.get(city)!;
  };
  const brokerCity = new Map(state.brokers.map((b) => [b.id, b.city]));
  const cur = currencyOf(state);
  for (const b of state.brokers) if (b.status === "approved") row(b.city).brokers += 1;
  for (const l of state.leads) row(l.brokerId ? brokerCity.get(l.brokerId) ?? l.city : l.city).leads += 1;
  for (const r of state.reservations) row(brokerCity.get(r.brokerId) ?? "Unknown").reservations += 1;
  for (const s of state.sales) {
    if (s.stage === "cancelled") continue;
    const r = row(brokerCity.get(s.brokerId) ?? "Unknown");
    r.sales += 1;
    r.salesValueUsd += toUsd(s.priceUsd, cur(s.projectId));
  }
  return [...rows.values()].sort((a, b) => b.salesValueUsd - a.salesValueUsd || b.leads - a.leads);
}

export interface PipelineStage {
  key: string;
  label: string;
  count: number;
  valueUsd: number;
}

/** Pipeline counts and values; values are in USD (PKR converted). */
export function salesPipeline(state: DistributionState, developerId?: string): PipelineStage[] {
  const cur = currencyOf(state);
  const projectIds = new Set(state.projects.filter((p) => !developerId || p.developerId === developerId).map((p) => p.id));
  const units = new Map(state.units.map((u) => [u.id, u]));
  const inScope = (unitId: string) => projectIds.has(units.get(unitId)?.projectId ?? "");
  const leads = state.leads.filter((l) => !developerId || (l.interestProjectId && projectIds.has(l.interestProjectId)));
  const openLeads = leads.filter((l) => ["new", "contacted", "qualified"].includes(l.status));
  const requested = state.reservations.filter((r) => r.status === "requested" && inScope(r.unitId));
  const booked = state.sales.filter((s) => s.stage === "booked" && projectIds.has(s.projectId));
  const sold = state.sales.filter((s) => s.stage === "sold" && projectIds.has(s.projectId));
  return [
    { key: "leads", label: "Open leads", count: openLeads.length, valueUsd: openLeads.reduce((t, l) => t + (l.budgetUsd ?? 0), 0) },
    { key: "requested", label: "Reservation requested", count: requested.length, valueUsd: requested.reduce((t, r) => { const u = units.get(r.unitId); return t + (u ? toUsd(u.priceUsd, cur(u.projectId)) : 0); }, 0) },
    { key: "booked", label: "Reserved / booked", count: booked.length, valueUsd: booked.reduce((t, s) => t + toUsd(s.priceUsd, cur(s.projectId)), 0) },
    { key: "sold", label: "Sold", count: sold.length, valueUsd: sold.reduce((t, s) => t + toUsd(s.priceUsd, cur(s.projectId)), 0) },
  ];
}

export function pendingReservations(state: DistributionState, developerId?: string) {
  const projectIds = new Set(state.projects.filter((p) => !developerId || p.developerId === developerId).map((p) => p.id));
  return state.reservations
    .filter((r) => r.status === "requested")
    .map((r) => ({ reservation: r, unit: state.units.find((u) => u.id === r.unitId)! }))
    .filter(({ unit }) => unit && projectIds.has(unit.projectId))
    .sort((a, b) => a.reservation.requestedAt.localeCompare(b.reservation.requestedAt));
}
