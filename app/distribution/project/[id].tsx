import { useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FileText, Link2, Table2 } from "lucide-react-native";
import { planSummary, usd } from "../../../features/distribution/format";
import { brokerUnits, inventorySummary } from "../../../features/distribution/selectors";
import { openCollateral, sharePaymentPlans, sharePriceList } from "../../../features/distribution/share";
import { ProjectGallery } from "../../../features/distribution/ProjectGallery";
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

  return (
    <DScreen eyebrow={developer?.name} title={project.name} subtitle={`${project.district}, ${project.city}, ${project.country}`} backTo="/distribution/broker">
      <ProjectGallery project={project} />

      <Card style={{ backgroundColor: project.accentColor, gap: 6 }}>
        <Text style={styles.heroText}>{project.description}</Text>
        <Text style={styles.heroMeta}>Handover {project.handover} · Your commission {project.commissionRate}% · Prices in USD</Text>
      </Card>

      {project.amenities.length ? (
        <View style={styles.tags}>
          {project.amenities.map((a) => <Text key={a} style={styles.tag}>{a}</Text>)}
        </View>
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
                  <Text style={styles.price}>{usd(u.priceUsd)}</Text>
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
  heroText: { color: "#fff", fontSize: 13, lineHeight: 19 },
  heroMeta: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "600" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { fontSize: 11, color: C.primary, backgroundColor: C.primarySoft, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  planText: { fontSize: 12, color: C.text, fontWeight: "500", flexShrink: 1, textAlign: "right" },
  colRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: C.border },
  download: { fontSize: 12, color: C.primary, fontWeight: "600" },
  unitRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: C.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  code: { fontSize: 13, color: C.text, fontWeight: "600" },
  price: { fontSize: 13, fontWeight: "700", color: C.text },
});
