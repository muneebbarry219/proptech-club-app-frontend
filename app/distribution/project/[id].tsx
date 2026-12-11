import { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle2, FileText, Link2, MapPin, Table2 } from "lucide-react-native";
import { money, moneyCompact, planSummary } from "../../../features/distribution/format";
import { CoverPill, MediaStrip, ProjectCover, mediaOfKind } from "../../../features/distribution/media";
import { brokerUnits, inventorySummary } from "../../../features/distribution/selectors";
import { openCollateral, sharePaymentPlans, sharePriceList } from "../../../features/distribution/share";
import { useDistribution } from "../../../features/distribution/store";
import {
  C, Card, Chips, DScreen, Empty, InventoryBar, KV, Muted, Row, Section, StatusBadge, Strong, UNIT_STATUS_COLOR,
} from "../../../features/distribution/ui";

export default function BrokerProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state } = useDistribution();
  const brokerId = state.actor?.role === "broker" ? state.actor.brokerId : null;
  const project = state.projects.find((p) => p.id === id);
  const units = useMemo(() => (brokerId && project ? brokerUnits(state, brokerId, project.id) : []), [state, brokerId, project]);
  const visible = !!project && !!brokerId && state.access.some((a) => a.brokerId === brokerId && a.projectId === project.id) && project.status === "active";
  const [type, setType] = useState("all");
  const [onlyAvailable, setOnlyAvailable] = useState(true);

  if (!project || !visible) {
    return (
      <DScreen title="Project" backTo="/distribution/broker">
        <Empty title="Not authorised" text="This project is not shared with your account." />
      </DScreen>
    );
  }

  const developer = state.developers.find((d) => d.id === project.developerId);
  const summary = inventorySummary(units);
  const types = Array.from(new Set(units.map((u) => u.unitType)));
  const shown = units.filter((u) => (type === "all" || u.unitType === type) && (!onlyAvailable || u.status === "available"));
  const availablePrices = units.filter((u) => u.status === "available").map((u) => u.priceUsd);
  const fromPrice = availablePrices.length ? Math.min(...availablePrices) : null;
  const photos = mediaOfKind(project, "photo");
  const plans = mediaOfKind(project, "floor_plan");
  const maps = mediaOfKind(project, "map");

  return (
    <DScreen eyebrow={developer?.name} title={project.name} subtitle={`${project.district}, ${project.city}, ${project.country}`} backTo="/distribution/broker">
      <ProjectCover project={project} height={260} radius={22}>
        <Row style={{ gap: 6, flexWrap: "wrap" }}>
          {developer ? <CoverPill>{developer.name}</CoverPill> : null}
          <CoverPill>Handover {project.handover || "TBC"}</CoverPill>
        </Row>
        <Text style={styles.heroTitle} numberOfLines={2}>{project.name}</Text>
        <Row style={{ gap: 5 }}>
          <MapPin size={13} color="rgba(255,255,255,0.85)" strokeWidth={2.2} />
          <Text style={styles.heroPlace} numberOfLines={1}>{[project.district, project.city].filter(Boolean).join(", ")}</Text>
        </Row>
      </ProjectCover>

      <Card style={styles.facts}>
        <Fact label="Starting from" value={fromPrice !== null ? moneyCompact(fromPrice, project.currency) : "—"} />
        <View style={styles.factDivider} />
        <Fact label="Available" value={`${summary.byStatus.available} units`} />
        <View style={styles.factDivider} />
        <Fact label="Your commission" value={`${project.commissionRate}%`} accent />
      </Card>

      {photos.length ? (
        <Section title="Gallery">
          <MediaStrip items={photos} size={130} />
        </Section>
      ) : null}

      {project.description ? (
        <Section title="About the project">
          <Card><Text style={styles.about}>{project.description}</Text></Card>
        </Section>
      ) : null}

      {project.amenities.length ? (
        <Section title="Amenities">
          <View style={styles.tags}>
            {project.amenities.map((a) => (
              <View key={a} style={styles.tag}>
                <CheckCircle2 size={13} color={C.primary} strokeWidth={2.2} />
                <Text style={styles.tagText}>{a}</Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {plans.length || maps.length ? (
        <Section title="Floor plans & location">
          <MediaStrip items={[...plans, ...maps]} size={150} contain />
        </Section>
      ) : null}

      <Section title="Payment plans">
        <Card>
          {project.paymentPlans.map((p) => <KV key={p.id} label={p.name} value={<Text style={styles.planText}>{planSummary(p)}</Text>} />)}
        </Card>
      </Section>

      <Section title="Marketing collateral">
        <Card>
          <Collateral icon={Table2} title="Price list — available units (CSV)" onPress={() => sharePriceList(project, units)} />
          <Collateral icon={FileText} title="Payment plan sheet" onPress={() => sharePaymentPlans(project)} />
          {project.collateral.map((c) => (
            <Collateral key={c.id} icon={Link2} title={c.title} onPress={() => openCollateral(c)} />
          ))}
          {project.collateral.length === 0 ? <Muted style={{ marginTop: 6 }}>Brochures and renders appear here when the developer shares them.</Muted> : null}
        </Card>
      </Section>

      <Section title="Inventory">
        <Card><InventoryBar byStatus={summary.byStatus} total={summary.total} /></Card>
        <Chips
          value={onlyAvailable ? "available" : "all"}
          onChange={(v) => setOnlyAvailable(v === "available")}
          options={[{ value: "available", label: "Available only", count: summary.byStatus.available }, { value: "all", label: "All units", count: summary.total }]}
        />
        <Chips value={type} onChange={setType} options={[{ value: "all", label: "All types" }, ...types.map((t) => ({ value: t, label: t }))]} />
        {shown.length === 0 ? (
          <Empty title="No matching units" />
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {shown.map((u) => (
              <TouchableOpacity key={u.id} style={styles.unitRow} onPress={() => router.push(`/distribution/unit/${u.id}` as any)} activeOpacity={0.7}>
                <View style={[styles.dot, { backgroundColor: UNIT_STATUS_COLOR[u.status] }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.code}>{u.code}{u.allocatedBrokerId === brokerId ? "  ★ exclusive" : ""}</Text>
                  <Muted>{u.unitType} · {u.areaSqm} m² · {u.floor === 0 ? u.tower : `Fl ${u.floor}`} · {u.view}</Muted>
                </View>
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <Text style={styles.price}>{money(u.priceUsd, project.currency)}</Text>
                  {u.status !== "available" ? <StatusBadge status={u.status} /> : null}
                </View>
              </TouchableOpacity>
            ))}
          </Card>
        )}
      </Section>
    </DScreen>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, accent && { color: "#15803D" }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function Collateral({ icon: Icon, title, onPress }: { icon: typeof Link2; title: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.colRow} activeOpacity={0.7}>
      <Icon size={16} color={C.primary} />
      <Strong style={{ flex: 1, fontSize: 13 }}>{title}</Strong>
      <Text style={styles.download}>Download</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  heroTitle: { color: "#fff", fontSize: 26, fontWeight: "800", letterSpacing: -0.4 },
  heroPlace: { color: "rgba(255,255,255,0.88)", fontSize: 13, fontWeight: "500", flexShrink: 1 },
  facts: { flexDirection: "row", alignItems: "center", paddingVertical: 14, marginTop: -2 },
  fact: { flex: 1, alignItems: "center", gap: 3, paddingHorizontal: 4 },
  factDivider: { width: 0.5, alignSelf: "stretch", backgroundColor: C.border },
  factLabel: { fontSize: 11, color: C.muted, fontWeight: "600" },
  factValue: { fontSize: 15, color: C.text, fontWeight: "800" },
  about: { fontSize: 13, lineHeight: 20, color: "#3A3F58" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: {
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", paddingHorizontal: 10, paddingVertical: 7,
    borderRadius: 12, borderWidth: 0.5, borderColor: C.border,
  },
  tagText: { fontSize: 12, color: C.text, fontWeight: "600" },
  planText: { fontSize: 12, color: C.text, fontWeight: "500", flexShrink: 1, textAlign: "right" },
  colRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: C.border },
  download: { fontSize: 12, color: C.primary, fontWeight: "600" },
  unitRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: C.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  code: { fontSize: 13, color: C.text, fontWeight: "600" },
  price: { fontSize: 13, fontWeight: "700", color: C.text },
});
