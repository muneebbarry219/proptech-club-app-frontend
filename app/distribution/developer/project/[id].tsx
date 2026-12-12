import { useMemo, useState } from "react";
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Archive, CircleDollarSign, Download, FileSpreadsheet, LayoutGrid, Link2, Pencil, Plus, Send, Trash2 } from "lucide-react-native";
import { money, moneyCompact, planSummary } from "../../../../features/distribution/format";
import { CoverPill, MediaManager, ProjectCover, coverOf } from "../../../../features/distribution/media";
import { ProjectGallery } from "../../../../features/distribution/ProjectGallery";
import { inventorySummary, projectUnits } from "../../../../features/distribution/selectors";
import { openCollateral, sharePaymentPlans, sharePriceList } from "../../../../features/distribution/share";
import { useDistribution } from "../../../../features/distribution/store";
import type { CollateralKind, UnitStatus } from "../../../../features/distribution/types";
import {
  Button, C, Card, Chips, DScreen, Empty, Field, InventoryBar, Muted, Row, Section, Stat, StatGrid, StatusBadge, Strong,
  UNIT_STATUS_COLOR, confirmAction,
} from "../../../../features/distribution/ui";

type Filter = "all" | UnitStatus;

export default function DeveloperProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state, act } = useDistribution();
  const project = state.projects.find((p) => p.id === id);
  const units = useMemo(() => (project ? projectUnits(state, project.id) : []), [state, project]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [planOpen, setPlanOpen] = useState(false);
  const [collateralOpen, setCollateralOpen] = useState(false);

  const canManage =
    !!project && (state.actor?.role === "admin" || (state.actor?.role === "developer" && state.actor.developerId === project.developerId));

  if (!project || !canManage) {
    return (
      <DScreen title="Project" backTo="/distribution/developer">
        <Empty title="Project not available" text="This project belongs to another developer, or it was removed." />
      </DScreen>
    );
  }

  const summary = inventorySummary(units);
  const approvedBrokers = state.brokers.filter((b) => b.status === "approved");
  const shown = units.filter(
    (u) => (filter === "all" || u.status === filter) && (!query.trim() || u.code.toLowerCase().includes(query.trim().toLowerCase())),
  );

  const isAdmin = state.actor?.role === "admin";
  const unitIds = new Set(units.map((u) => u.id));
  const hasHistory =
    state.sales.some((s) => s.projectId === project.id) || state.reservations.some((r) => unitIds.has(r.unitId));

  const setStatus = (status: "active" | "draft" | "archived") =>
    act((api) => api.updateProject(project.id, { status }), status === "active" ? "Published to brokers" : undefined,
      status === "active" ? "Brokers with access can now see available units." : undefined);

  return (
    <DScreen
      eyebrow="Project management"
      title={project.name}
      subtitle={`${project.district}, ${project.city}`}
      backTo="/distribution/developer"
      right={<StatusBadge status={project.status} />}
    >
      <ProjectCover project={project} height={200} radius={20}>
        <Row style={{ gap: 6, flexWrap: "wrap" }}>
          <CoverPill>{project.currency} · Handover {project.handover || "TBC"}</CoverPill>
          {!coverOf(project) ? <CoverPill tone="light">Add photos below</CoverPill> : null}
        </Row>
        <Text style={styles.heroTitle} numberOfLines={1}>{project.name}</Text>
        <Text style={styles.heroPlace} numberOfLines={1}>{[project.district, project.city, project.country].filter(Boolean).join(", ")}</Text>
      </ProjectCover>

      <StatGrid>
        <Stat icon={LayoutGrid} label="Units" value={summary.total} />
        <Stat icon={CircleDollarSign} label="Available value" value={moneyCompact(summary.availableValueUsd, project.currency)} tone="green" hint={`${summary.byStatus.available} units`} />
      </StatGrid>
      <Card><InventoryBar byStatus={summary.byStatus} total={summary.total} /></Card>

      <Row style={{ flexWrap: "wrap" }}>
        <Button small label="Upload Excel/CSV" icon={FileSpreadsheet} onPress={() => router.push({ pathname: "/distribution/developer/import", params: { projectId: project.id } } as any)} />
        <Button small variant="secondary" label="Edit details" icon={Pencil} onPress={() => router.push({ pathname: "/distribution/developer/project-form", params: { id: project.id } } as any)} />
        <Button small variant="secondary" label="Export price list" icon={Download} onPress={() => sharePriceList(project, units)} />
      </Row>

      {project.status === "draft" ? (
        <Card style={styles.notice}>
          <Strong>Draft — not visible to brokers</Strong>
          <Muted style={{ marginVertical: 6 }}>Upload inventory, check payment plans, then publish.</Muted>
          <Button label="Publish to broker network" icon={Send} disabled={summary.total === 0} onPress={() => setStatus("active")} />
        </Card>
      ) : project.status === "active" ? (
        <Button variant="ghost" small label="Unpublish (back to draft)" onPress={() => setStatus("draft")} />
      ) : (
        <Button variant="secondary" label="Re-activate project" onPress={() => setStatus("active")} />
      )}

      <ProjectGallery project={project} />

      <Section title="Manage pictures">
        <Card>
          <MediaManager project={project} />
        </Card>
      </Section>

      <Section title="Payment plans" action={<Button small variant="ghost" icon={Plus} label="Add" onPress={() => setPlanOpen((v) => !v)} />}>
        {planOpen ? <PlanForm onSave={async (plan) => { if (await act((api) => api.savePaymentPlan(project.id, plan))) setPlanOpen(false); }} /> : null}
        {project.paymentPlans.map((plan) => (
          <Card key={plan.id}>
            <Row style={{ justifyContent: "space-between" }}>
              <Strong style={{ flex: 1 }}>{plan.name}</Strong>
              <TouchableOpacity
                accessibilityLabel={`Remove ${plan.name}`}
                onPress={() => confirmAction("Remove plan?", plan.name, "Remove", () => void act((api) => api.removePaymentPlan(project.id, plan.id)))}
              >
                <Trash2 size={16} color={C.faint} />
              </TouchableOpacity>
            </Row>
            <Muted>{planSummary(plan)}</Muted>
          </Card>
        ))}
      </Section>

      <Section title="Share with brokers">
        <Card>
          <Muted style={{ marginBottom: 6 }}>Approved brokers in the LandTrack network. Sharing lets them see available units and request reservations.</Muted>
          {approvedBrokers.map((b) => {
            const shared = state.access.some((a) => a.brokerId === b.id && a.projectId === project.id);
            const allocated = units.filter((u) => u.allocatedBrokerId === b.id).length;
            return (
              <Row key={b.id} style={styles.listRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{b.agency}</Text>
                  <Muted>{b.city}{allocated ? ` · ${allocated} exclusive units` : ""}</Muted>
                </View>
                <Switch
                  value={shared}
                  onValueChange={(on) => { void act((api) => (on ? api.grantAccess(b.id, project.id) : api.revokeAccess(b.id, project.id))); }}
                  trackColor={{ true: C.primary, false: "#D4D4E0" }}
                />
              </Row>
            );
          })}
          <Muted style={{ marginTop: 6 }}>To allocate a unit exclusively to one broker, open the unit.</Muted>
        </Card>
      </Section>

      <Section title="Marketing collateral" action={<Button small variant="ghost" icon={Plus} label="Add link" onPress={() => setCollateralOpen((v) => !v)} />}>
        {collateralOpen ? (
          <CollateralForm onSave={async (item) => { if (await act((api) => api.addCollateral(project.id, item))) setCollateralOpen(false); }} />
        ) : null}
        <Card>
          <CollateralRow title="Price list (available units, CSV)" sub="Generated live from inventory" onPress={() => sharePriceList(project, units)} />
          <CollateralRow title="Payment plan sheet" sub="Generated live" onPress={() => sharePaymentPlans(project)} />
          {project.collateral.map((c) => (
            <CollateralRow
              key={c.id}
              title={c.title}
              sub={c.kind.replace("_", " ")}
              onPress={() => openCollateral(c)}
              onRemove={() => confirmAction("Remove link?", c.title, "Remove", () => void act((api) => api.removeCollateral(project.id, c.id)))}
            />
          ))}
        </Card>
      </Section>

      <Section title={`Unit inventory · ${shown.length}`}>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search unit code" placeholderTextColor={C.faint} style={styles.search} autoCapitalize="characters" />
        <Chips<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: summary.total },
            { value: "available", label: "Available", count: summary.byStatus.available },
            { value: "blocked", label: "Blocked", count: summary.byStatus.blocked },
            { value: "reserved", label: "Reserved", count: summary.byStatus.reserved },
            { value: "sold", label: "Sold", count: summary.byStatus.sold },
          ]}
        />
        {shown.length === 0 ? (
          <Empty title="No units" text={summary.total ? "Nothing matches this filter." : "Upload the developer's Excel sheet to add units."} />
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {shown.map((u) => {
              const allocated = u.allocatedBrokerId ? state.brokers.find((b) => b.id === u.allocatedBrokerId)?.agency : null;
              return (
                <TouchableOpacity key={u.id} style={styles.unitRow} activeOpacity={0.7} onPress={() => router.push(`/distribution/unit/${u.id}` as any)}>
                  <View style={[styles.dot, { backgroundColor: UNIT_STATUS_COLOR[u.status] }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{u.code}</Text>
                    <Muted>{u.unitType} · {u.areaSqm} m² · {u.view}{allocated ? ` · ⟶ ${allocated}` : ""}</Muted>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 3 }}>
                    <Text style={styles.price}>{money(u.priceUsd, project.currency)}</Text>
                    <StatusBadge status={u.status} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </Card>
        )}
      </Section>

      <Section title="Remove project">
        <Card style={{ gap: 10 }}>
          {project.status !== "archived" ? (
            <>
              <Muted>Archiving hides the project from all brokers. Its units, bookings and commissions stay on record, and you can re-activate it later.</Muted>
              <Button
                variant="secondary"
                icon={Archive}
                label="Archive project"
                onPress={() =>
                  confirmAction("Archive this project?", `${project.name} will be hidden from brokers.`, "Archive", () => void setStatus("archived"))
                }
              />
            </>
          ) : (
            <Muted>This project is archived and hidden from brokers.</Muted>
          )}
          {isAdmin ? (
            hasHistory ? (
              <Muted>It can't be deleted because it has reservations or sales. Archive it instead.</Muted>
            ) : (
              <Button
                variant="danger"
                icon={Trash2}
                label="Delete project permanently"
                onPress={() =>
                  confirmAction(
                    "Delete this project?",
                    `${project.name}, its ${summary.total} units, payment plans, material and broker access will be deleted. This can't be undone.`,
                    "Delete",
                    async () => {
                      if (await act((api) => api.deleteProject(project.id), "Project deleted")) {
                        router.replace("/distribution/admin" as any);
                      }
                    },
                  )
                }
              />
            )
          ) : null}
        </Card>
      </Section>
    </DScreen>
  );
}

function CollateralRow({ title, sub, onPress, onRemove }: { title: string; sub: string; onPress: () => void; onRemove?: () => void }) {
  return (
    <Row style={styles.listRow}>
      <TouchableOpacity style={{ flex: 1, flexDirection: "row", gap: 10, alignItems: "center" }} onPress={onPress} activeOpacity={0.7}>
        <Link2 size={16} color={C.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Muted style={{ textTransform: "capitalize" }}>{sub}</Muted>
        </View>
      </TouchableOpacity>
      {onRemove ? (
        <TouchableOpacity onPress={onRemove} accessibilityLabel={`Remove ${title}`}>
          <Trash2 size={16} color={C.faint} />
        </TouchableOpacity>
      ) : null}
    </Row>
  );
}

function PlanForm({ onSave }: { onSave: (plan: { name: string; downPaymentPct: number; installmentPct: number; installmentCount: number; installmentFrequency: "monthly" | "quarterly"; handoverPct: number }) => void }) {
  const [name, setName] = useState("");
  const [down, setDown] = useState("10");
  const [inst, setInst] = useState("50");
  const [count, setCount] = useState("24");
  const [quarterly, setQuarterly] = useState(false);
  const [handover, setHandover] = useState("40");
  const n = (v: string) => Number(v.replace(/[^\d.]/g, "")) || 0;
  const total = n(down) + n(inst) + n(handover);
  return (
    <Card style={{ gap: 10 }}>
      <Field label="Plan name" value={name} onChangeText={setName} placeholder="e.g. 10/50/40 Easy Plan" />
      <Row>
        <View style={{ flex: 1 }}><Field label="Down %" value={down} onChangeText={setDown} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Installments %" value={inst} onChangeText={setInst} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Handover %" value={handover} onChangeText={setHandover} keyboardType="numeric" /></View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}><Field label="No. of installments" value={count} onChangeText={setCount} keyboardType="numeric" /></View>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Muted>Quarterly</Muted>
          <Switch value={quarterly} onValueChange={setQuarterly} trackColor={{ true: C.primary, false: "#D4D4E0" }} />
        </View>
      </Row>
      <Muted style={{ color: Math.abs(total - 100) < 0.01 ? "#15803D" : "#B45309" }}>Total {total}% (must be 100%)</Muted>
      <Button
        label="Save plan"
        onPress={() => onSave({ name, downPaymentPct: n(down), installmentPct: n(inst), installmentCount: Math.round(n(count)), installmentFrequency: quarterly ? "quarterly" : "monthly", handoverPct: n(handover) })}
      />
    </Card>
  );
}

const KINDS: Array<{ value: CollateralKind; label: string }> = [
  { value: "brochure", label: "Brochure" },
  { value: "floor_plans", label: "Floor plans" },
  { value: "price_list", label: "Price list" },
  { value: "video", label: "Video" },
  { value: "other", label: "Other" },
];

function CollateralForm({ onSave }: { onSave: (item: { title: string; kind: CollateralKind; url: string }) => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<CollateralKind>("brochure");
  return (
    <Card style={{ gap: 10 }}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Project brochure (English)" />
      <Field label="Link" value={url} onChangeText={setUrl} placeholder="https://…" autoCapitalize="none" keyboardType="url" hint="Google Drive, Dropbox or website link to the file." />
      <Chips<CollateralKind> options={KINDS} value={kind} onChange={setKind} />
      <Button label="Share with brokers" onPress={() => onSave({ title, url, kind })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  heroPlace: { color: "rgba(255,255,255,0.88)", fontSize: 12, fontWeight: "500" },
  notice: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  listRow: { paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: C.border },
  rowTitle: { fontSize: 13, color: C.text, fontWeight: "600" },
  search: {
    backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "rgba(49,47,184,0.16)",
    paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: C.text,
  },
  unitRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 0.5, borderBottomColor: C.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  price: { fontSize: 13, fontWeight: "700", color: C.text },
});
