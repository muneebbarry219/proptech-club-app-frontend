import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, ChevronRight, CircleDollarSign, Clock, FileCheck2, UserPlus, Users } from "lucide-react-native";
import { money, moneyCompact, relativeTime, shortDate, usd, usdCompact } from "../../../features/distribution/format";
import { CoverPill } from "../../../features/distribution/media";
import { ProjectCollage } from "../../../features/distribution/ProjectGallery";
import { brokerPerformance, brokerProjects, brokerUnits } from "../../../features/distribution/selectors";
import { useDistribution } from "../../../features/distribution/store";
import type { LeadStatus } from "../../../features/distribution/types";
import {
  Button, C, Card, Chips, DScreen, Empty, Muted, Row, Stat, StatGrid, StatusBadge, Strong,
} from "../../../features/distribution/ui";

type Tab = "projects" | "buyers" | "bookings" | "commission";
const EDITABLE: LeadStatus[] = ["new", "contacted", "qualified", "lost"];

export default function BrokerDashboard() {
  const router = useRouter();
  const { state, act } = useDistribution();
  const [tab, setTab] = useState<Tab>("projects");
  const brokerId = state.actor?.role === "broker" ? state.actor.brokerId : null;
  const broker = state.brokers.find((b) => b.id === brokerId);

  if (!broker) {
    return (
      <DScreen title="Broker Dashboard">
        <Empty title="No broker account" text="Apply to join the broker network from the previous screen." />
      </DScreen>
    );
  }

  if (broker.status !== "approved") {
    return (
      <DScreen eyebrow="Broker Dashboard" title={broker.agency} subtitle={`${broker.contactName} · ${broker.city}`}>
        <Card style={{ gap: 8, alignItems: "center", paddingVertical: 24 }}>
          <Clock size={28} color="#B45309" />
          <Strong>{broker.status === "pending" ? "Application under review" : `Account ${broker.status}`}</Strong>
          <Muted style={{ textAlign: "center" }}>
            {broker.status === "pending"
              ? "LandTrack verifies your registration documents and approves your account. You will then see the projects you are authorised to sell."
              : "Contact LandTrack to restore access."}
          </Muted>
          <StatusBadge status={broker.status} />
        </Card>
        {broker.status === "pending" || broker.status === "rejected" ? (
          <Button
            label={broker.status === "rejected" ? "Correct and resend application" : "Check or update my details"}
            variant="secondary"
            onPress={() => router.push("/distribution/broker/register" as any)}
          />
        ) : null}
      </DScreen>
    );
  }

  const projects = brokerProjects(state, broker.id);
  const leads = state.leads.filter((l) => l.brokerId === broker.id);
  const reservations = state.reservations.filter((r) => r.brokerId === broker.id);
  const commissions = state.commissions.filter((c) => c.brokerId === broker.id);
  const perf = brokerPerformance(state).find((p) => p.broker.id === broker.id)!;
  const pending = reservations.filter((r) => r.status === "requested").length;

  return (
    <DScreen eyebrow="Broker Dashboard" title={broker.agency} subtitle={`${broker.contactName} · ${broker.city}`}>
      <StatGrid>
        <Stat icon={Building2} label="Authorised projects" value={projects.length} />
        <Stat icon={Users} label="Active buyers" value={perf.activeLeads} hint={`${leads.length} registered`} />
        <Stat icon={FileCheck2} label="Bookings" value={perf.booked + perf.sold} hint={pending ? `${pending} awaiting developer` : undefined} tone="blue" />
        <Stat icon={CircleDollarSign} label="Commission earned" value={usdCompact(perf.commissionEarnedUsd + perf.commissionPaidUsd)} hint={`${usdCompact(perf.commissionPendingUsd)} pending`} tone="green" />
      </StatGrid>

      <Chips<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "projects", label: "Projects", count: projects.length },
          { value: "buyers", label: "Buyers", count: leads.length },
          { value: "bookings", label: "Bookings", count: reservations.length },
          { value: "commission", label: "Commission" },
        ]}
      />

      {tab === "projects" ? (
        projects.length === 0 ? (
          <Empty title="No projects yet" text="LandTrack assigns projects to your account after approval." />
        ) : (
          projects.map((p) => {
            const units = brokerUnits(state, broker.id, p.id);
            const available = units.filter((u) => u.status === "available");
            const from = available.length ? Math.min(...available.map((u) => u.priceUsd)) : null;
            const developer = state.developers.find((d) => d.id === p.developerId);
            return (
              <Card key={p.id} style={styles.projectCard} onPress={() => router.push(`/distribution/project/${p.id}` as any)}>
                <ProjectCollage project={p}>
                  <Row style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.coverTitle} numberOfLines={1}>{p.name}</Text>
                      <Text style={styles.coverSub} numberOfLines={1}>{developer?.name} · {p.district || p.city}</Text>
                    </View>
                    {from !== null ? <CoverPill tone="light">from {moneyCompact(from, p.currency)}</CoverPill> : null}
                  </Row>
                </ProjectCollage>
                <Row style={styles.projectMeta}>
                  <Text style={styles.metric}>{available.length} available</Text>
                  <Text style={styles.metricMuted}>{p.city}, {p.country}</Text>
                  <Text style={[styles.metric, { color: "#15803D" }]}>{p.commissionRate}% commission</Text>
                  <ChevronRight size={16} color={C.faint} />
                </Row>
              </Card>
            );
          })
        )
      ) : null}

      {tab === "buyers" ? (
        <>
          <Button label="Register a buyer" icon={UserPlus} onPress={() => router.push("/distribution/lead-form" as any)} />
          {leads.length === 0 ? <Empty title="No buyers yet" text="Registered buyers are protected to you." /> : null}
          {leads.map((l) => {
            const project = state.projects.find((p) => p.id === l.interestProjectId);
            const locked = l.status === "reserved" || l.status === "won";
            return (
              <Card key={l.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong style={{ flex: 1 }}>{l.fullName}</Strong>
                  <StatusBadge status={l.status} />
                </Row>
                <Muted>{l.phone} · {l.city}{l.budgetUsd ? ` · budget ${usdCompact(l.budgetUsd)}` : ""}</Muted>
                <Muted>{project ? `Interested in ${project.name}` : "No project selected"}{l.source === "landtrack_campaign" ? " · allocated by LandTrack" : ""}</Muted>
                {l.protectedUntil ? <Text style={styles.protected}>Protected until {shortDate(l.protectedUntil)}</Text> : null}
                {!locked ? (
                  <View style={{ marginTop: 8 }}>
                    <Chips<LeadStatus>
                      value={l.status}
                      onChange={(status) => void act((api) => api.setLeadStatus(l.id, status))}
                      options={EDITABLE.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })}
        </>
      ) : null}

      {tab === "bookings" ? (
        reservations.length === 0 ? (
          <Empty title="No reservations yet" text="Open a project, choose an available unit and request a reservation for your buyer." />
        ) : (
          reservations.map((r) => {
            const unit = state.units.find((u) => u.id === r.unitId);
            const project = state.projects.find((p) => p.id === unit?.projectId);
            const lead = state.leads.find((l) => l.id === r.leadId);
            const sale = state.sales.find((s) => s.reservationId === r.id);
            return (
              <Card key={r.id} onPress={unit ? () => router.push(`/distribution/unit/${unit.id}` as any) : undefined}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong>{unit?.code} · {money(unit?.priceUsd ?? 0, project?.currency)}</Strong>
                  <StatusBadge status={sale ? sale.stage : r.status} label={sale ? (sale.stage === "booked" ? "reserved" : sale.stage) : r.status === "requested" ? "awaiting developer" : r.status} />
                </Row>
                <Muted>{project?.name} · for {lead?.fullName}</Muted>
                <Muted>
                  Requested {shortDate(r.requestedAt)}
                  {r.status === "requested" ? ` · hold expires ${relativeTime(r.holdExpiresAt)}` : r.decidedAt ? ` · decided ${shortDate(r.decidedAt)}` : ""}
                </Muted>
                {r.decisionNote ? <Muted>Developer: “{r.decisionNote}”</Muted> : null}
              </Card>
            );
          })
        )
      ) : null}

      {tab === "commission" ? (
        <>
          <StatGrid>
            <Stat label="Pending (booked)" value={usd(perf.commissionPendingUsd)} tone="amber" />
            <Stat label="Payable (sold)" value={usd(perf.commissionEarnedUsd)} tone="blue" />
            <Stat label="Paid" value={usd(perf.commissionPaidUsd)} tone="green" />
            <Stat label="Sales value" value={usdCompact(perf.salesValueUsd)} />
          </StatGrid>
          <Muted>Commission becomes payable when the developer confirms the sale (SPA signed). LandTrack processes payouts.</Muted>
          {commissions.length === 0 ? <Empty title="No commission yet" /> : null}
          {commissions.map((c) => {
            const sale = state.sales.find((s) => s.id === c.saleId);
            const unit = state.units.find((u) => u.id === sale?.unitId);
            const currency = state.projects.find((p) => p.id === sale?.projectId)?.currency;
            return (
              <Card key={c.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong>{money(c.amountUsd, currency)}</Strong>
                  <StatusBadge status={c.status} label={c.status === "earned" ? "payable" : c.status} />
                </Row>
                <Muted>{unit?.code} · {c.ratePct}% of {money(sale?.priceUsd ?? 0, currency)}{c.paidAt ? ` · paid ${shortDate(c.paidAt)}` : ""}</Muted>
              </Card>
            );
          })}
        </>
      ) : null}
    </DScreen>
  );
}

const styles = StyleSheet.create({
  accent: { position: "absolute", left: 0, top: 14, bottom: 14, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  metric: { fontSize: 12, color: C.text, fontWeight: "600" },
  metricMuted: { fontSize: 12, color: C.muted, flex: 1, textAlign: "center" },
  projectCard: { padding: 0, overflow: "hidden" },
  projectMeta: { justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  coverTitle: { color: "#fff", fontSize: 19, fontWeight: "800", letterSpacing: -0.2 },
  coverSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "500" },
  protected: { fontSize: 11, color: "#0F766E", fontWeight: "600", marginTop: 4 },
});
