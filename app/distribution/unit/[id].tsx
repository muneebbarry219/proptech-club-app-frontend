import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarClock, Save, Send, Share2, UserPlus } from "lucide-react-native";
import { money, paymentSchedule, pkrIndicative, relativeTime, shortDate, usd } from "../../../features/distribution/format";
import { brokerCanSeeUnit } from "../../../features/distribution/logic";
import { MediaPreview, MediaStrip, ProjectCover, floorPlanFor, mediaOfKind } from "../../../features/distribution/media";
import { shareUnitSheet } from "../../../features/distribution/share";
import { useDistribution } from "../../../features/distribution/store";
import { UNIT_STATUSES, type UnitStatus } from "../../../features/distribution/types";
import {
  Button, C, Card, Chips, DScreen, Empty, Field, FloorPlan, KV, Muted, Row, Section, StatusBadge, Strong,
  confirmAction, handled,
} from "../../../features/distribution/ui";

export default function UnitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, act, busy } = useDistribution();
  const unit = state.units.find((u) => u.id === id);
  const project = unit ? state.projects.find((p) => p.id === unit.projectId) : undefined;
  const actor = state.actor;
  const brokerId = actor?.role === "broker" ? actor.brokerId : null;
  const isManager =
    !!project && (actor?.role === "admin" || (actor?.role === "developer" && actor.developerId === project.developerId));
  const visible = !!unit && (isManager || (brokerId !== null && brokerCanSeeUnit(state, brokerId, unit)));

  const [planId, setPlanId] = useState(project?.paymentPlans[0]?.id ?? "");
  const [leadId, setLeadId] = useState("");
  const [note, setNote] = useState("");
  const [price, setPrice] = useState(unit ? String(unit.priceUsd) : "");

  if (!unit || !project || !visible) {
    return (
      <DScreen title="Unit">
        <Empty title="Unit not available" text="It may have been allocated to another broker or your access changed." />
      </DScreen>
    );
  }

  const plan = project.paymentPlans.find((p) => p.id === planId) ?? project.paymentPlans[0];
  const history = state.reservations.filter((r) => r.unitId === unit.id);
  const myPending = brokerId ? history.find((r) => r.brokerId === brokerId && r.status === "requested") : undefined;
  const myBuyers = brokerId
    ? state.leads.filter(
        (l) => l.brokerId === brokerId && !["won", "lost", "reserved"].includes(l.status)
          && !state.reservations.some((r) => r.leadId === l.id && r.status === "requested"),
      )
    : [];
  const accessBrokers = state.brokers.filter(
    (b) => b.status === "approved" && state.access.some((a) => a.brokerId === b.id && a.projectId === project.id),
  );

  const reserve = () => {
    if (!brokerId) return;
    if (!leadId) return handled({ ok: false, error: "Select the buyer this reservation is for." });
    const lead = state.leads.find((l) => l.id === leadId);
    confirmAction(
      "Request reservation?",
      `${unit.code} (${money(unit.priceUsd, project.currency)}) will be blocked for ${lead?.fullName} while ${state.developers.find((d) => d.id === project.developerId)?.name} reviews the request.`,
      "Send request",
      async () => {
        const ok = await act(
          (api) => api.requestReservation({ unitId: unit.id, leadId, paymentPlanId: plan?.id ?? null, note }),
          "Reservation requested",
          "The unit is blocked for 72 hours while the developer reviews it. Track it under Bookings.",
        );
        if (ok) {
          setNote("");
          setLeadId("");
        }
      },
    );
  };

  return (
    <DScreen eyebrow={project.name} title={unit.code} subtitle={`${unit.unitType} · ${unit.tower}`} right={<StatusBadge status={unit.status} />}>
      <ProjectCover project={project} height={210} radius={20}>
        <Text style={styles.priceLabel}>{project.name} · List price</Text>
        <Text style={styles.price}>{money(unit.priceUsd, project.currency)}</Text>
        {project.currency === "USD" ? <Text style={styles.pkr}>{pkrIndicative(unit.priceUsd)} (indicative)</Text> : null}
        <Text style={styles.perSqm}>
          {unit.areaSqm
            ? project.currency === "PKR"
              ? `${money(unit.priceUsd / (unit.areaSqm * 10.764), "PKR")} / sq ft`
              : `${usd(unit.priceUsd / unit.areaSqm)} / m²`
            : ""}
        </Text>
      </ProjectCover>

      {unit.status === "blocked" && unit.holdExpiresAt ? (
        <Card style={styles.notice}>
          <Row><CalendarClock size={16} color="#B45309" /><Strong>On hold — expires {relativeTime(unit.holdExpiresAt)}</Strong></Row>
          <Muted>Awaiting developer decision on a broker reservation request.</Muted>
        </Card>
      ) : null}

      <Card>
        <KV label="Type" value={unit.unitType} />
        <KV label="Bedrooms" value={unit.bedrooms === 0 ? "Studio" : unit.bedrooms} />
        <KV label="Area" value={`${unit.areaSqm} m² · ${Math.round(unit.areaSqm * 10.764)} sq ft`} />
        <KV label="Building / floor" value={`${unit.tower} · ${unit.floor === 0 ? "Ground" : `Floor ${unit.floor}`}`} />
        <KV label="View" value={unit.view || "—"} />
        <KV label="Handover" value={project.handover} />
        {isManager && unit.externalRef ? <KV label="Developer ref." value={unit.externalRef} /> : null}
      </Card>

      <Section title="Floor plan">
        {(() => {
          const plan = floorPlanFor(project, unit);
          return plan ? (
            <View style={{ gap: 6 }}>
              <MediaPreview item={plan} height={260} />
              <Muted>{plan.caption ? `${plan.caption} · ` : ""}Tap to zoom</Muted>
            </View>
          ) : (
            <FloorPlan bedrooms={unit.bedrooms} areaSqm={unit.areaSqm} accent={project.accentColor} />
          );
        })()}
      </Section>

      {mediaOfKind(project, "photo").length ? (
        <Section title="Project photos">
          <MediaStrip items={mediaOfKind(project, "photo")} size={110} />
        </Section>
      ) : null}

      <Section title="Payment plan">
        <Chips value={plan?.id ?? ""} onChange={setPlanId} options={project.paymentPlans.map((p) => ({ value: p.id, label: p.name }))} />
        {plan ? (
          <Card>
            {paymentSchedule(plan, unit.priceUsd).map((line) => (
              <KV key={line.label} label={`${line.label} · ${line.pct}%`} value={line.label.includes("×") ? `${money(line.amountUsd, project.currency)} each` : money(line.amountUsd, project.currency)} />
            ))}
          </Card>
        ) : null}
        <Button variant="secondary" icon={Share2} label="Share unit sheet with buyer" onPress={() => shareUnitSheet(project, unit)} />
      </Section>

      {brokerId ? (
        <Section title="Reserve for a buyer">
          {myPending ? (
            <Card style={{ gap: 8 }}>
              <Strong>Your request is awaiting the developer</Strong>
              <Muted>Requested {shortDate(myPending.requestedAt)} · hold expires {relativeTime(myPending.holdExpiresAt)}</Muted>
              <Button
                variant="danger"
                small
                label="Withdraw request"
                onPress={() => confirmAction("Withdraw request?", "The unit goes back to available.", "Withdraw", () => void act((api) => api.cancelReservation(myPending.id), "Request withdrawn"))}
              />
            </Card>
          ) : unit.status !== "available" ? (
            <Empty title={`This unit is ${unit.status}`} text="Choose another available unit." />
          ) : (
            <Card style={{ gap: 10 }}>
              <Muted>Buyer (only your protected buyers are listed)</Muted>
              {myBuyers.length ? (
                <Chips value={leadId} onChange={setLeadId} options={myBuyers.map((l) => ({ value: l.id, label: l.fullName }))} />
              ) : (
                <Muted>No eligible buyers yet.</Muted>
              )}
              <Button small variant="secondary" icon={UserPlus} label="Register a new buyer" onPress={() => router.push({ pathname: "/distribution/lead-form", params: { projectId: project.id } } as any)} />
              <Field label="Note to developer (optional)" value={note} onChangeText={setNote} placeholder="e.g. Token received, buyer visiting the site next month" multiline />
              <Button label={busy ? "Sending…" : "Request reservation"} icon={Send} onPress={reserve} disabled={busy} />
            </Card>
          )}
        </Section>
      ) : null}

      {isManager ? (
        <Section title="Manage unit">
          <Card style={{ gap: 10 }}>
            <Row style={{ alignItems: "flex-end" }}>
              <View style={{ flex: 1 }}>
                <Field label={`Price (${project.currency})`} value={price} onChangeText={setPrice} keyboardType="numeric" />
              </View>
              <Button
                small
                icon={Save}
                label="Save"
                onPress={() => void act((api) => api.updateUnit(unit.id, { priceUsd: Number(price.replace(/[^\d.]/g, "")) }), "Price updated")}
              />
            </Row>
            <Muted>Availability</Muted>
            <Chips<UnitStatus>
              value={unit.status}
              onChange={(status) => void act((api) => api.updateUnit(unit.id, { status }))}
              options={UNIT_STATUSES.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))}
            />
            <Muted>Allocation</Muted>
            <Chips<string>
              value={unit.allocatedBrokerId ?? "__all"}
              onChange={(v) => void act((api) => api.updateUnit(unit.id, { allocatedBrokerId: v === "__all" ? null : v }))}
              options={[{ value: "__all", label: "All brokers with access" }, ...accessBrokers.map((b) => ({ value: b.id, label: `Only ${b.agency}` }))]}
            />
          </Card>
          {history.length ? (
            <Card>
              <Strong>Reservation history</Strong>
              {history.map((r) => (
                <Row key={r.id} style={styles.historyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyText}>{state.leads.find((l) => l.id === r.leadId)?.fullName} · {state.brokers.find((b) => b.id === r.brokerId)?.agency}</Text>
                    <Muted>{shortDate(r.requestedAt)}</Muted>
                  </View>
                  <StatusBadge status={r.status} />
                </Row>
              ))}
            </Card>
          ) : null}
        </Section>
      ) : null}
    </DScreen>
  );
}

const styles = StyleSheet.create({
  priceLabel: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "600" },
  price: { color: "#fff", fontSize: 30, fontWeight: "800", marginTop: 2 },
  pkr: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },
  perSqm: { color: "rgba(255,255,255,0.7)", fontSize: 11, marginTop: 6 },
  notice: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A", gap: 4 },
  historyRow: { paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: C.border },
  historyText: { fontSize: 13, color: C.text },
});
