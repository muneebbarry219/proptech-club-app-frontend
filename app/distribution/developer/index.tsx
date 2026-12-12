import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, Check, CircleDollarSign, Clock, FileCheck2, KeyRound, Plug, Plus, X } from "lucide-react-native";
import { money, moneyCompact, relativeTime, shortDate, toUsd, usdCompact } from "../../../features/distribution/format";
import { ProjectCollage } from "../../../features/distribution/ProjectGallery";
import {
  brokerPerformance, currencyOf, developerProjects, inventorySummary, pendingReservations, projectUnits, salesPipeline,
} from "../../../features/distribution/selectors";
import { useDistribution } from "../../../features/distribution/store";
import {
  Button, C, Card, DScreen, Empty, InventoryBar, Muted, Row, Section, Stat, StatGrid, StatusBadge, Strong,
  confirmAction,
} from "../../../features/distribution/ui";

export default function DeveloperDashboard() {
  const router = useRouter();
  const { state, me, act } = useDistribution();
  const developerId = state.actor?.role === "developer" ? state.actor.developerId : null;
  const developer = state.developers.find((d) => d.id === developerId);

  if (!developer) {
    return (
      <DScreen title="Developer Dashboard">
        <Empty
          title="No developer access"
          text={me?.isAdmin ? "Open a developer from the Admin dashboard → Developers." : "Your account is not linked to a developer company. Contact LandTrack."}
        />
      </DScreen>
    );
  }

  // Admins can open any company; members only get the dashboard once LandTrack has approved it.
  if (developer.status !== "approved" && !me?.isAdmin) {
    const note = state.developerKyc.find((k) => k.developerId === developer.id)?.reviewNote;
    const copy = {
      pending: {
        title: "Verification in progress",
        text: "LandTrack is reviewing your company documents. You'll be able to list projects and upload inventory as soon as your company is approved.",
      },
      rejected: {
        title: "Application not approved",
        text: "LandTrack could not approve your company with the details provided. Update your application and send it again.",
      },
      suspended: {
        title: "Company suspended",
        text: "Your projects are hidden from brokers while your company is suspended. Contact LandTrack to restore access.",
      },
    }[developer.status];
    return (
      <DScreen eyebrow="Developer Dashboard" title={developer.name} subtitle={[developer.city, developer.country].filter(Boolean).join(", ")}>
        <Card style={{ gap: 8 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Strong style={{ flex: 1 }}>{copy.title}</Strong>
            <StatusBadge status={developer.status} label={developer.status === "pending" ? "under review" : developer.status} />
          </Row>
          <Muted>{copy.text}</Muted>
          {note ? <Muted style={{ color: C.text }}>LandTrack's note: {note}</Muted> : null}
          <Muted>Applied {relativeTime(developer.appliedAt)}</Muted>
        </Card>
        {developer.status !== "suspended" && developer.createdBy === me?.userId ? (
          <Button
            label={developer.status === "rejected" ? "Update and resubmit" : "Edit application"}
            variant={developer.status === "rejected" ? "primary" : "secondary"}
            onPress={() => router.push("/distribution/developer/register" as any)}
          />
        ) : null}
      </DScreen>
    );
  }

  const projects = developerProjects(state, developer.id);
  const projectIds = new Set(projects.map((p) => p.id));
  const units = state.units.filter((u) => projectIds.has(u.projectId));
  const cur = currencyOf(state);
  // One currency across the developer's projects is shown as is; a mix is totalled in USD.
  const currencies = new Set(projects.map((p) => p.currency));
  const totalCurrency = currencies.size === 1 ? [...currencies][0] : "USD";
  const summary = inventorySummary(units, (u) => (totalCurrency === "USD" ? toUsd(u.priceUsd, cur(u.projectId)) : u.priceUsd));
  const pending = pendingReservations(state, developer.id);
  const booked = state.sales.filter((s) => s.stage === "booked" && projectIds.has(s.projectId));
  const pipeline = salesPipeline(state, developer.id);
  const performance = brokerPerformance(state, developer.id).filter((p) => p.projects > 0 || p.leads > 0);

  const decide = (reservationId: string, approve: boolean, label: string) =>
    confirmAction(
      approve ? "Approve reservation?" : "Reject reservation?",
      approve
        ? `${label} will be marked reserved, and a booking and broker commission will be recorded.`
        : `${label} will be released back to available inventory.`,
      approve ? "Approve" : "Reject",
      () => void act((api) => api.decideReservation(reservationId, approve, approve ? "" : "Rejected by developer"), approve ? "Reservation approved" : "Reservation rejected"),
    );

  return (
    <DScreen eyebrow="Developer Dashboard" title={developer.name} subtitle={`${developer.city}, ${developer.country}`}>
      <StatGrid>
        <Stat icon={Building2} label="Units on platform" value={summary.total} hint={`${projects.length} projects`} />
        <Stat icon={KeyRound} label="Available" value={summary.byStatus.available} hint={moneyCompact(summary.availableValueUsd, totalCurrency)} tone="green" />
        <Stat icon={Clock} label="Awaiting your approval" value={pending.length} tone={pending.length ? "amber" : undefined} />
        <Stat icon={CircleDollarSign} label="Sold via brokers" value={usdCompact(pipeline[3].valueUsd)} hint={`${pipeline[3].count} units`} tone="blue" />
      </StatGrid>

      <Section title="Reservation approvals">
        {pending.length === 0 ? (
          <Empty title="No pending requests" text="Broker reservation requests appear here for approval." />
        ) : (
          pending.map(({ reservation: r, unit }) => {
            const lead = state.leads.find((l) => l.id === r.leadId);
            const broker = state.brokers.find((b) => b.id === r.brokerId);
            const project = state.projects.find((p) => p.id === unit.projectId);
            const plan = project?.paymentPlans.find((p) => p.id === r.paymentPlanId);
            return (
              <Card key={r.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong>{unit.code} · {money(unit.priceUsd, cur(unit.projectId))}</Strong>
                  <StatusBadge status="requested" />
                </Row>
                <Muted>{project?.name} · {unit.unitType} · {unit.areaSqm} m²</Muted>
                <View style={styles.meta}>
                  <Text style={styles.metaText}>Buyer: {lead?.fullName} ({lead?.city})</Text>
                  <Text style={styles.metaText}>Broker: {broker?.agency}, {broker?.city}</Text>
                  <Text style={styles.metaText}>Plan: {plan?.name ?? "Not specified"}</Text>
                  {r.note ? <Text style={styles.metaText}>Note: “{r.note}”</Text> : null}
                  <Text style={styles.hold}>Unit blocked · hold expires {relativeTime(r.holdExpiresAt)}</Text>
                </View>
                <Row>
                  <Button label="Approve" icon={Check} variant="success" small onPress={() => decide(r.id, true, unit.code)} style={{ flex: 1 }} />
                  <Button label="Reject" icon={X} variant="danger" small onPress={() => decide(r.id, false, unit.code)} style={{ flex: 1 }} />
                </Row>
              </Card>
            );
          })
        )}
      </Section>

      {booked.length > 0 ? (
        <Section title="Bookings awaiting SPA signature">
          {booked.map((sale) => {
            const unit = state.units.find((u) => u.id === sale.unitId);
            const lead = state.leads.find((l) => l.id === sale.leadId);
            const broker = state.brokers.find((b) => b.id === sale.brokerId);
            return (
              <Card key={sale.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong>{unit?.code} · {money(sale.priceUsd, cur(sale.projectId))}</Strong>
                  <StatusBadge status="booked" />
                </Row>
                <Muted>{lead?.fullName} via {broker?.agency} · booked {shortDate(sale.bookedAt)}</Muted>
                <Row style={{ marginTop: 10 }}>
                  <Button
                    label="Confirm sale"
                    icon={FileCheck2}
                    small
                    style={{ flex: 1 }}
                    onPress={() => confirmAction("Confirm sale?", "Marks the unit sold and makes the broker's commission payable.", "Confirm", () =>
                      void act((api) => api.confirmSale(sale.id), "Sale confirmed"))}
                  />
                  <Button
                    label="Cancel booking"
                    variant="danger"
                    small
                    style={{ flex: 1 }}
                    onPress={() => confirmAction("Cancel booking?", "Returns the unit to inventory and voids the commission.", "Cancel booking", () =>
                      void act((api) => api.cancelSale(sale.id), "Booking cancelled"))}
                  />
                </Row>
              </Card>
            );
          })}
        </Section>
      ) : null}

      <Section
        title="Projects"
        action={<Button small label="New project" icon={Plus} onPress={() => router.push("/distribution/developer/project-form" as any)} />}
      >
        {projects.map((p) => {
          const ps = inventorySummary(projectUnits(state, p.id));
          const brokers = state.access.filter((a) => a.projectId === p.id).length;
          return (
            <Card key={p.id} style={styles.bannerCard} onPress={() => router.push(`/distribution/developer/project/${p.id}` as any)}>
              <View style={styles.banner}><ProjectCollage project={p} /></View>
              <Row style={{ justifyContent: "space-between", marginBottom: 2 }}>
                <Strong style={{ flex: 1, fontSize: 17 }}>{p.name}</Strong>
                <StatusBadge status={p.status} />
              </Row>
              <Muted style={{ marginBottom: 10 }}>
                {p.district}, {p.city} · Handover {p.handover} · {brokers} broker{brokers === 1 ? "" : "s"} · {p.commissionRate}% commission
              </Muted>
              <InventoryBar byStatus={ps.byStatus} total={ps.total} />
              {ps.total === 0 ? <Text style={styles.warn}>No inventory yet — tap to upload from Excel/CSV.</Text> : null}
            </Card>
          );
        })}
        <Button label="Inventory API integration" icon={Plug} variant="secondary" onPress={() => router.push("/distribution/developer/integration" as any)} />
      </Section>

      <Section title="Sales pipeline">
        <Card>
          {pipeline.map((stage) => (
            <Row key={stage.key} style={styles.pipeRow}>
              <Text style={styles.pipeLabel}>{stage.label}</Text>
              <Text style={styles.pipeCount}>{stage.count}</Text>
              <Text style={styles.pipeValue}>{usdCompact(stage.valueUsd)}</Text>
            </Row>
          ))}
          <Muted style={{ marginTop: 6 }}>Open-lead value is the buyers' stated budget.</Muted>
        </Card>
      </Section>

      <Section title="Broker-wise leads & sales">
        {performance.length === 0 ? (
          <Empty title="No brokers yet" text="LandTrack grants broker access to your projects." />
        ) : (
          <Card style={{ paddingHorizontal: 0 }}>
            <View style={[styles.tr, styles.th]}>
              <Text style={[styles.td, { flex: 2, textAlign: "left" }]}>Broker</Text>
              <Text style={styles.td}>Leads</Text>
              <Text style={styles.td}>Booked</Text>
              <Text style={styles.td}>Sold</Text>
              <Text style={[styles.td, { flex: 1.3 }]}>Value</Text>
            </View>
            {performance.map((p) => (
              <View key={p.broker.id} style={styles.tr}>
                <View style={{ flex: 2 }}>
                  <Text style={styles.cellStrong} numberOfLines={1}>{p.broker.agency}</Text>
                  <Muted>{p.broker.city}</Muted>
                </View>
                <Text style={styles.td}>{p.leads}</Text>
                <Text style={styles.td}>{p.booked}</Text>
                <Text style={styles.td}>{p.sold}</Text>
                <Text style={[styles.td, { flex: 1.3, color: C.text, fontWeight: "600" }]}>{usdCompact(p.salesValueUsd)}</Text>
              </View>
            ))}
          </Card>
        )}
      </Section>
    </DScreen>
  );
}

const styles = StyleSheet.create({
  bannerCard: { overflow: "hidden" },
  banner: { marginTop: -14, marginHorizontal: -14, marginBottom: 12 },
  meta: { backgroundColor: "#F8F8FC", borderRadius: 12, padding: 10, marginVertical: 10, gap: 3 },
  metaText: { fontSize: 12, color: C.text },
  hold: { fontSize: 11, color: "#B45309", fontWeight: "600", marginTop: 2 },
  warn: { fontSize: 12, color: "#B45309", marginTop: 8, fontWeight: "500" },
  pipeRow: { paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: C.border },
  pipeLabel: { flex: 1, fontSize: 13, color: C.text },
  pipeCount: { width: 40, textAlign: "right", fontSize: 13, fontWeight: "700", color: C.text },
  pipeValue: { width: 70, textAlign: "right", fontSize: 13, color: C.muted },
  tr: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: C.border },
  th: { paddingTop: 0 },
  td: { flex: 1, fontSize: 12, color: C.muted, textAlign: "right" },
  cellStrong: { fontSize: 13, color: C.text, fontWeight: "600" },
});
