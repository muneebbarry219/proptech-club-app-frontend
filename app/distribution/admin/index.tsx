import { useEffect, useMemo, useState } from "react";
import { Linking, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Archive, Ban, Building2, Check, Link2, Plus, RotateCcw, Trash2, UserPlus, Wallet, X } from "lucide-react-native";
import { normalizeUserRole, useAuth } from "../../../context/AuthContext";
import { money, shortDate, toUsd, usd, usdCompact } from "../../../features/distribution/format";
import { ProjectCover } from "../../../features/distribution/media";
import {
  brokerPerformance, cityReport, currencyOf, inventorySummary, projectUnits, salesPipeline,
} from "../../../features/distribution/selectors";
import { useDistribution } from "../../../features/distribution/store";
import { PK_CITIES, type PkCity } from "../../../features/distribution/types";
import {
  Button, C, Card, Chips, DScreen, Empty, Field, InventoryBar, KV, Muted, Row, Section, Stat, StatGrid, StatusBadge, Strong,
  DocumentGrid, DocumentTile, InfoGroup, InfoRow, confirmAction, notify,
} from "../../../features/distribution/ui";

type Tab = "overview" | "developers" | "brokers" | "access" | "leads" | "commission";

export default function AdminDashboard() {
  const router = useRouter();
  const { state, me, act } = useDistribution();
  const [tab, setTab] = useState<Tab>("overview");
  const [accessBroker, setAccessBroker] = useState<string>("");
  const [leadFilter, setLeadFilter] = useState<"unassigned" | "all">("unassigned");
  const [assigning, setAssigning] = useState<string | null>(null);

  if (!me?.isAdmin || state.actor?.role !== "admin") {
    return (
      <DScreen title="LandTrack Admin">
        <Empty title="Admins only" text="This dashboard is available to LandTrack admin accounts." />
      </DScreen>
    );
  }

  const pendingBrokers = state.brokers.filter((b) => b.status === "pending");
  const pendingDevelopers = state.developers.filter((d) => d.status === "pending");
  const approved = state.brokers.filter((b) => b.status === "approved");
  const pipeline = salesPipeline(state);
  const cities = cityReport(state);
  const perf = brokerPerformance(state);
  const unassigned = state.leads.filter((l) => !l.brokerId);
  const payable = state.commissions.filter((c) => c.status === "earned");
  const cur = currencyOf(state);
  const saleCurrency = (saleId: string) => cur(state.sales.find((s) => s.id === saleId)?.projectId);
  const selectedBroker = state.brokers.find((b) => b.id === (accessBroker || approved[0]?.id));
  const leads = leadFilter === "unassigned" ? unassigned : state.leads;

  return (
    <DScreen eyebrow="LandTrack Admin" title="Distribution control centre" subtitle="Developers · brokers · leads · sales">
      <Chips<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "overview", label: "Overview" },
          { value: "developers", label: "Developers", count: pendingDevelopers.length || undefined },
          { value: "brokers", label: "Brokers", count: pendingBrokers.length || undefined },
          { value: "access", label: "Access" },
          { value: "leads", label: "Leads", count: unassigned.length || undefined },
          { value: "commission", label: "Commission" },
        ]}
      />

      {tab === "overview" ? (
        <>
          <StatGrid>
            <Stat label="Developers / projects" value={`${state.developers.length} / ${state.projects.length}`} />
            <Stat
              label="Brokers in network"
              value={state.brokers.length}
              hint={`${approved.length} approved${pendingBrokers.length ? ` · ${pendingBrokers.length} pending` : ""}`}
              tone={pendingBrokers.length ? "amber" : undefined}
            />
            <Stat label="Sales via network" value={usdCompact(pipeline[2].valueUsd + pipeline[3].valueUsd)} hint={`${pipeline[2].count + pipeline[3].count} units`} tone="blue" />
            <Stat label="Commission payable" value={usd(payable.reduce((t, c) => t + toUsd(c.amountUsd, saleCurrency(c.saleId)), 0))} tone="green" />
          </StatGrid>

          <Section title="Sales pipeline">
            <Card>
              {pipeline.map((s) => (
                <Row key={s.key} style={styles.row}>
                  <Text style={styles.label}>{s.label}</Text>
                  <Text style={styles.num}>{s.count}</Text>
                  <Text style={styles.val}>{usdCompact(s.valueUsd)}</Text>
                </Row>
              ))}
            </Card>
          </Section>

          <Section title="City-wise report (Pakistan)">
            <Card style={{ paddingHorizontal: 0 }}>
              <View style={[styles.tr, { paddingTop: 0 }]}>
                <Text style={[styles.td, styles.tdFirst]}>City</Text>
                <Text style={styles.td}>Brokers</Text>
                <Text style={styles.td}>Leads</Text>
                <Text style={styles.td}>Res.</Text>
                <Text style={styles.td}>Sales</Text>
                <Text style={[styles.td, { flex: 1.3 }]}>Value</Text>
              </View>
              {cities.map((c) => (
                <View key={c.city} style={styles.tr}>
                  <Text style={[styles.td, styles.tdFirst, styles.tdStrong]}>{c.city}</Text>
                  <Text style={styles.td}>{c.brokers}</Text>
                  <Text style={styles.td}>{c.leads}</Text>
                  <Text style={styles.td}>{c.reservations}</Text>
                  <Text style={styles.td}>{c.sales}</Text>
                  <Text style={[styles.td, styles.tdStrong, { flex: 1.3 }]}>{usdCompact(c.salesValueUsd)}</Text>
                </View>
              ))}
            </Card>
          </Section>
        </>
      ) : null}

      {tab === "developers" ? (
        <Section title={`Awaiting verification · ${pendingDevelopers.length}`}>
          {pendingDevelopers.length === 0 ? <Empty title="No pending developer applications" /> : null}
          {pendingDevelopers.map((d) => <DeveloperApplicationCard key={d.id} developerId={d.id} />)}
        </Section>
      ) : null}

      {tab === "developers" ? <DevelopersTab /> : null}

      {tab === "developers" ? (
        state.developers.filter((d) => d.status !== "pending").map((d) => (
          <Section key={d.id} title={d.name} action={<StatusBadge status={d.status} />}>
            <Muted>{[d.city, d.country].filter(Boolean).join(", ")}{d.tagline ? ` · ${d.tagline}` : ""}</Muted>
            {d.status === "rejected" ? (
              <>
                <Muted>Rejected. The developer can update the application and resubmit it.</Muted>
                <RemoveApplication kind="developer" id={d.id} name={d.name} />
              </>
            ) : (
              <Row>
                {d.status === "approved" ? (
                  <Button small variant="danger" icon={Ban} label="Suspend"
                    onPress={() => confirmAction("Suspend developer?", `${d.name} can't manage projects, and brokers stop seeing its projects, until reinstated.`, "Suspend",
                      () => void act((api) => api.reviewDeveloper(d.id, "suspended"), "Developer suspended"))} />
                ) : (
                  <Button small variant="secondary" icon={RotateCcw} label="Reinstate"
                    onPress={() => void act((api) => api.reviewDeveloper(d.id, "approved"), "Developer reinstated")} />
                )}
              </Row>
            )}
            <DeveloperMembers developerId={d.id} />
            <Button small variant="secondary" icon={Plus} label="New project for this developer" style={{ alignSelf: "flex-start" }}
              onPress={() => router.push({ pathname: "/distribution/developer/project-form", params: { developerId: d.id } } as any)} />
            {state.projects.filter((p) => p.developerId === d.id).map((p) => {
              const units = projectUnits(state, p.id);
              const sum = inventorySummary(units);
              const brokers = state.access.filter((a) => a.projectId === p.id).length;
              const unitIds = new Set(units.map((u) => u.id));
              const hasHistory =
                state.sales.some((s) => s.projectId === p.id) || state.reservations.some((r) => unitIds.has(r.unitId));
              return (
                <Card key={p.id} style={styles.bannerCard} onPress={() => router.push(`/distribution/developer/project/${p.id}` as any)}>
                  <ProjectCover project={p} height={130} radius={0} fade={false} style={styles.banner} />
                  <Row style={{ justifyContent: "space-between", marginBottom: 4 }}>
                    <Strong style={{ flex: 1 }}>{p.name}</Strong>
                    <StatusBadge status={p.status} />
                    {hasHistory ? (
                      p.status !== "archived" ? (
                        <TouchableOpacity
                          accessibilityLabel={`Archive ${p.name}`}
                          hitSlop={10}
                          style={styles.iconBtn}
                          onPress={() =>
                            confirmAction(
                              "Archive this project?",
                              `${p.name} has reservations or sales, so it can't be deleted. Archiving hides it from brokers and keeps its records.`,
                              "Archive",
                              () => void act((api) => api.updateProject(p.id, { status: "archived" }), "Project archived"),
                            )
                          }
                        >
                          <Archive size={17} color={C.muted} />
                        </TouchableOpacity>
                      ) : null
                    ) : (
                      <TouchableOpacity
                        accessibilityLabel={`Delete ${p.name}`}
                        hitSlop={10}
                        style={styles.iconBtn}
                        onPress={() =>
                          confirmAction(
                            "Delete this project?",
                            `${p.name}, its ${sum.total} units, payment plans, material and broker access will be deleted. This can't be undone.`,
                            "Delete",
                            () => void act((api) => api.deleteProject(p.id), "Project deleted"),
                          )
                        }
                      >
                        <Trash2 size={17} color={C.danger} />
                      </TouchableOpacity>
                    )}
                  </Row>
                  <Muted style={{ marginBottom: 8 }}>{p.city} · {sum.total} units · {brokers} brokers · {p.commissionRate}%</Muted>
                  <InventoryBar byStatus={sum.byStatus} total={sum.total} />
                </Card>
              );
            })}
            {state.projects.every((p) => p.developerId !== d.id) ? (
              <Button small variant="danger" icon={Trash2} label="Delete company" style={{ alignSelf: "flex-start" }}
                onPress={() => confirmAction("Delete this company?",
                  `${d.name}, its verification details and linked accounts will be removed. This can't be undone.`, "Delete",
                  () => void act((api) => api.deleteDeveloper(d.id), "Company deleted"))} />
            ) : null}
          </Section>
        ))
      ) : null}

      {tab === "brokers" ? (
        <>
          <AddBroker />
          <Section title={`Awaiting approval · ${pendingBrokers.length}`}>
            {pendingBrokers.length === 0 ? <Empty title="No pending applications" /> : null}
            {pendingBrokers.length > 1 ? (
              <Card style={{ gap: 8 }}>
                <Muted>
                  Members who signed up in the app as Broker / Consultant join here automatically as pending.
                  Approving them all marks their documents as verified.
                </Muted>
                <Button
                  variant="success"
                  icon={Check}
                  label={`Verify and approve all ${pendingBrokers.length} pending`}
                  onPress={() =>
                    confirmAction(
                      "Approve all pending brokers?",
                      `${pendingBrokers.length} brokers will be marked as verified and approved. They will only see projects you or a developer give them access to.`,
                      "Approve all",
                      () => void act((api) => api.approvePendingBrokers(), "Brokers approved", "Grant project access in the Access tab."),
                    )
                  }
                />
              </Card>
            ) : null}
            {pendingBrokers.map((b) => (
              <Card key={b.id} style={{ gap: 6 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong style={{ flex: 1 }}>{b.agency}</Strong>
                  <StatusBadge status={b.status} />
                </Row>
                <KV label="Contact" value={b.contactName} />
                <KV label="City" value={b.city} />
                <KV label="Phone / email" value={`${b.phone} · ${b.email}`} />
                <KV label="Registration no." value={b.licenseNo} />
                <KV label="Applied" value={shortDate(b.appliedAt)} />
                <Row style={styles.verify}>
                  <Text style={{ flex: 1, fontSize: 13, color: C.text }}>Documents verified (registration, CNIC)</Text>
                  <Switch
                    value={b.documentsVerified}
                    onValueChange={(v) => { void act((api) => api.setBrokerVerification(b.id, v)); }}
                    trackColor={{ true: C.primary, false: "#D4D4E0" }}
                  />
                </Row>
                <Row>
                  <Button small variant="success" icon={Check} label="Approve" style={{ flex: 1 }}
                    onPress={() => void act((api) => api.setBrokerStatus(b.id, "approved"), "Broker approved", "Now grant project access in the Access tab.")} />
                  <Button small variant="danger" icon={X} label="Reject" style={{ flex: 1 }}
                    onPress={() => confirmAction("Reject application?", b.agency, "Reject", () => void act((api) => api.setBrokerStatus(b.id, "rejected")))} />
                </Row>
                <RemoveApplication kind="broker" id={b.id} name={b.agency} />
              </Card>
            ))}
          </Section>
          <Section title="Broker network">
            {state.brokers.filter((b) => b.status !== "pending").map((b) => (
              <Card key={b.id}>
                <Row style={{ justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Strong>{b.agency}</Strong>
                    <Muted>{b.contactName} · {b.city} · {state.access.filter((a) => a.brokerId === b.id).length} projects</Muted>
                  </View>
                  <StatusBadge status={b.status} />
                </Row>
                <Row style={{ marginTop: 8 }}>
                  {b.status === "approved" ? (
                    <Button small variant="danger" icon={Ban} label="Suspend"
                      onPress={() => confirmAction("Suspend broker?", `${b.agency} loses access to all projects until reinstated.`, "Suspend", () => void act((api) => api.setBrokerStatus(b.id, "suspended")))} />
                  ) : (
                    <Button small variant="secondary" icon={RotateCcw} label="Reinstate" onPress={() => void act((api) => api.setBrokerStatus(b.id, "approved"), "Broker reinstated")} />
                  )}
                </Row>
                {b.status === "rejected" ? <RemoveApplication kind="broker" id={b.id} name={b.agency} /> : null}
                {!b.userId && b.status === "approved" ? <LinkBrokerAccount brokerId={b.id} agency={b.agency} /> : null}
              </Card>
            ))}
          </Section>
        </>
      ) : null}

      {tab === "access" ? (
        approved.length === 0 ? (
          <Empty title="No approved brokers" />
        ) : (
          <>
            <Muted>Choose a broker, then switch on the projects they may sell. Only active projects are visible to brokers.</Muted>
            <Chips value={selectedBroker?.id ?? ""} onChange={setAccessBroker} options={approved.map((b) => ({ value: b.id, label: b.agency }))} />
            {selectedBroker ? (
              <Card>
                {state.projects.map((p) => {
                  const on = state.access.some((a) => a.brokerId === selectedBroker.id && a.projectId === p.id);
                  const developer = state.developers.find((d) => d.id === p.developerId);
                  return (
                    <Row key={p.id} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.tdStrong}>{p.name}</Text>
                        <Muted>{developer?.name} · {p.status}</Muted>
                      </View>
                      <Switch
                        value={on}
                        onValueChange={(v) => { void act((api) => (v ? api.grantAccess(selectedBroker.id, p.id) : api.revokeAccess(selectedBroker.id, p.id))); }}
                        trackColor={{ true: C.primary, false: "#D4D4E0" }}
                      />
                    </Row>
                  );
                })}
              </Card>
            ) : null}
          </>
        )
      ) : null}

      {tab === "leads" ? (
        <>
          <Row>
            <View style={{ flex: 1 }}>
              <Chips value={leadFilter} onChange={setLeadFilter} options={[{ value: "unassigned", label: "Unassigned", count: unassigned.length }, { value: "all", label: "All leads", count: state.leads.length }]} />
            </View>
            <Button small icon={Plus} label="Capture" onPress={() => router.push("/distribution/lead-form" as any)} />
          </Row>
          {leads.length === 0 ? <Empty title="No leads here" text="Campaign leads captured by LandTrack wait here for allocation." /> : null}
          {leads.map((l) => {
            const broker = state.brokers.find((b) => b.id === l.brokerId);
            const project = state.projects.find((p) => p.id === l.interestProjectId);
            const closed = l.status === "won" || l.status === "reserved";
            return (
              <Card key={l.id} style={{ gap: 4 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Strong style={{ flex: 1 }}>{l.fullName}</Strong>
                  <StatusBadge status={l.status} />
                </Row>
                <Muted>{l.city} · {l.phone}{l.budgetUsd ? ` · ${usdCompact(l.budgetUsd)}` : ""}{project ? ` · ${project.name}` : ""}</Muted>
                <Muted>{broker ? `Broker: ${broker.agency} (${broker.city})` : "Unassigned"} · {l.source.replace(/_/g, " ")} · {shortDate(l.createdAt)}</Muted>
                {!closed ? (
                  assigning === l.id ? (
                    <Chips
                      value={l.brokerId ?? ""}
                      onChange={async (bid) => { if (await act((api) => api.assignLead(l.id, bid), "Lead allocated")) setAssigning(null); }}
                      options={approved.map((b) => ({ value: b.id, label: `${b.agency} · ${b.city}` }))}
                    />
                  ) : (
                    <Button small variant="secondary" label={broker ? "Reassign" : "Allocate to broker"} onPress={() => setAssigning(l.id)} style={{ alignSelf: "flex-start", marginTop: 4 }} />
                  )
                ) : null}
              </Card>
            );
          })}
        </>
      ) : null}

      {tab === "commission" ? (
        <>
          <Section title="Broker performance">
            <Card style={{ paddingHorizontal: 0 }}>
              <View style={[styles.tr, { paddingTop: 0 }]}>
                <Text style={[styles.td, styles.tdFirst, { flex: 2 }]}>Broker</Text>
                <Text style={styles.td}>Leads</Text>
                <Text style={styles.td}>Conv.</Text>
                <Text style={[styles.td, { flex: 1.2 }]}>Sales</Text>
                <Text style={[styles.td, { flex: 1.2 }]}>Comm.</Text>
              </View>
              {perf.filter((p) => p.broker.status !== "pending").map((p) => (
                <View key={p.broker.id} style={styles.tr}>
                  <View style={{ flex: 2 }}>
                    <Text style={styles.tdStrong} numberOfLines={1}>{p.broker.agency}</Text>
                    <Muted>{p.broker.city}</Muted>
                  </View>
                  <Text style={styles.td}>{p.leads}</Text>
                  <Text style={styles.td}>{p.conversionPct.toFixed(0)}%</Text>
                  <Text style={[styles.td, { flex: 1.2 }]}>{usdCompact(p.salesValueUsd)}</Text>
                  <Text style={[styles.td, styles.tdStrong, { flex: 1.2 }]}>{usdCompact(p.commissionPendingUsd + p.commissionEarnedUsd + p.commissionPaidUsd)}</Text>
                </View>
              ))}
            </Card>
          </Section>
          <Section title="Commission ledger">
            {state.commissions.length === 0 ? <Empty title="No commission yet" /> : null}
            {state.commissions.map((c) => {
              const sale = state.sales.find((s) => s.id === c.saleId);
              const unit = state.units.find((u) => u.id === sale?.unitId);
              const broker = state.brokers.find((b) => b.id === c.brokerId);
              return (
                <Card key={c.id}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Strong>{money(c.amountUsd, saleCurrency(c.saleId))} · {broker?.agency}</Strong>
                    <StatusBadge status={c.status} label={c.status === "earned" ? "payable" : c.status} />
                  </Row>
                  <Muted>{unit?.code} · {c.ratePct}% of {money(sale?.priceUsd ?? 0, saleCurrency(c.saleId))} · sale {sale?.stage}{c.paidAt ? ` · paid ${shortDate(c.paidAt)}` : ""}</Muted>
                  {c.status === "earned" ? (
                    <Button small variant="success" icon={Wallet} label="Mark as paid" style={{ alignSelf: "flex-start", marginTop: 8 }}
                      onPress={() => confirmAction("Record payout?", `${money(c.amountUsd, saleCurrency(c.saleId))} to ${broker?.agency}`, "Mark paid", () => void act((api) => api.markCommissionPaid(c.id), "Payout recorded"))} />
                  ) : null}
                </Card>
              );
            })}
          </Section>
        </>
      ) : null}
    </DScreen>
  );
}

// ── Developer companies & their app accounts ──────────────────

type ProfileLite = { id: string; full_name: string | null; company: string | null; role: string | null };

/** Profiles of app users, so the admin can link developer accounts to companies. */
function useProfiles() {
  const { apiFetch } = useAuth();
  const [profiles, setProfiles] = useState<ProfileLite[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiFetch("/profiles?select=id,full_name,company,role&order=full_name&limit=2000");
        if (!res.ok) throw new Error(`Could not load members (${res.status}).`);
        const rows = (await res.json()) as ProfileLite[];
        if (active) setProfiles(rows);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [apiFetch]);
  return { profiles, error };
}

function DevelopersTab() {
  const { act, busy } = useDistribution();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [tagline, setTagline] = useState("");

  const save = async () => {
    if (await act((api) => api.createDeveloper({ name, country, city, tagline }), "Developer added", "Now link the developer's app account to this company.")) {
      setOpen(false);
      setName(""); setCountry(""); setCity(""); setTagline("");
    }
  };

  return open ? (
    <Card style={{ gap: 10 }}>
      <Strong>New developer company</Strong>
      <Field label="Company name" value={name} onChangeText={setName} autoCapitalize="words" />
      <Field label="Country" value={country} onChangeText={setCountry} />
      <Field label="City" value={city} onChangeText={setCity} />
      <Field label="Short description" value={tagline} onChangeText={setTagline} />
      <Row>
        <Button label={busy ? "Saving…" : "Add developer"} icon={Building2} onPress={save} disabled={busy} style={{ flex: 1 }} />
        <Button label="Cancel" variant="ghost" onPress={() => setOpen(false)} />
      </Row>
    </Card>
  ) : (
    <Button label="Add developer company" icon={Plus} variant="secondary" onPress={() => setOpen(true)} />
  );
}

/**
 * Deletes a pending or rejected application, e.g. when someone registered in the wrong role.
 * The account can then register again, as a broker or as a developer. The database refuses
 * approved/suspended accounts and anyone with deals or projects on record.
 */
function RemoveApplication({ kind, id, name }: { kind: "broker" | "developer"; id: string; name: string }) {
  const { act, busy } = useDistribution();
  return (
    <Button
      small
      variant="ghost"
      icon={Trash2}
      label="Remove application"
      disabled={busy}
      style={{ alignSelf: "flex-start" }}
      onPress={() =>
        confirmAction(
          "Remove application?",
          `${name}'s ${kind} application will be deleted. The account can then register again, as a broker or as a developer.`,
          "Remove",
          () => void act(
            (api) => (kind === "broker" ? api.removeBrokerApplication(id) : api.removeDeveloperApplication(id)),
            "Application removed",
            "The account can now register again in the right role.",
          ),
        )
      }
    />
  );
}

/** Search app accounts that can still take a distribution role (not a broker, not in a developer company). */
function AccountPicker({ onPick, onCancel }: { onPick: (p: ProfileLite) => void; onCancel?: () => void }) {
  const { state } = useDistribution();
  const { profiles, error } = useProfiles();
  const [query, setQuery] = useState("");
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const brokerUsers = new Set(state.brokers.map((b) => b.userId).filter(Boolean));
    const devUsers = new Set(state.members.map((m) => m.userId));
    return profiles
      .filter((p) => !brokerUsers.has(p.id) && !devUsers.has(p.id))
      .filter((p) => !q || `${p.full_name ?? ""} ${p.company ?? ""}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [profiles, state.brokers, state.members, query]);

  return (
    <View style={{ gap: 6 }}>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search app accounts by name or company" placeholderTextColor={C.faint} style={styles.search} />
      {error ? <Muted style={{ color: "#B91C1C" }}>{error}</Muted> : null}
      {candidates.length === 0 && !error ? <Muted>No matching account. The broker can sign up in the app first.</Muted> : null}
      {candidates.map((p) => (
        <TouchableOpacity key={p.id} style={styles.row} onPress={() => onPick(p)}>
          <Text style={styles.tdStrong}>{p.full_name || "Unnamed member"}</Text>
          <Muted>{[p.company, p.role].filter(Boolean).join(" · ") || "App member"}</Muted>
        </TouchableOpacity>
      ))}
      {onCancel ? <Button small variant="ghost" label="Cancel" onPress={onCancel} style={{ alignSelf: "flex-start" }} /> : null}
    </View>
  );
}

/** Admin adds a broker directly; it is approved at once. */
function AddBroker() {
  const { act, busy } = useDistribution();
  const [open, setOpen] = useState(false);
  const [agency, setAgency] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState<PkCity>("Karachi");
  const [licenseNo, setLicenseNo] = useState("");
  const [account, setAccount] = useState<ProfileLite | null>(null);
  const [picking, setPicking] = useState(false);

  const reset = () => {
    setAgency(""); setContactName(""); setPhone(""); setEmail(""); setCity("Karachi"); setLicenseNo("");
    setAccount(null); setPicking(false); setOpen(false);
  };
  const save = async () => {
    const ok = await act(
      (api) => api.createBroker({ agency, contactName, phone, email, city, licenseNo }, account?.id ?? null),
      "Broker added",
      account ? "The broker is approved and can sign in now. Grant project access in the Access tab." : "The broker is approved. Link their app account so they can sign in.",
    );
    if (ok) reset();
  };

  if (!open) {
    return <Button label="Add broker" icon={UserPlus} variant="secondary" onPress={() => setOpen(true)} style={{ alignSelf: "flex-start" }} />;
  }
  return (
    <Card style={{ gap: 14, padding: 16 }}>
      <View>
        <Text style={styles.appName}>Add a broker</Text>
        <Muted>The broker is approved immediately. Use this for agencies LandTrack has already checked.</Muted>
      </View>
      <View style={{ gap: 12 }}>
        <Field label="Agency / company name" value={agency} onChangeText={setAgency} autoCapitalize="words" />
        <Field label="Contact person" value={contactName} onChangeText={setContactName} autoCapitalize="words" />
        <View style={styles.formGrid}>
          <View style={styles.formCell}>
            <Field label="Mobile / WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+92 3xx xxxxxxx" />
          </View>
          <View style={styles.formCell}>
            <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
          </View>
        </View>
        <Field label="Registration / license / CNIC no." value={licenseNo} onChangeText={setLicenseNo} />
        <View style={{ gap: 6 }}>
          <Text style={styles.groupTitle}>City</Text>
          <Chips<PkCity> value={city} onChange={setCity} options={PK_CITIES.map((c) => ({ value: c, label: c }))} />
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Text style={styles.groupTitle}>App account (to sign in)</Text>
        {account ? (
          <Row style={styles.verify}>
            <View style={{ flex: 1 }}>
              <Text style={styles.verifyTitle}>{account.full_name || "App member"}</Text>
              <Muted>{account.company || "Linked account"}</Muted>
            </View>
            <Button small variant="ghost" label="Change" onPress={() => { setAccount(null); setPicking(true); }} />
          </Row>
        ) : picking ? (
          <AccountPicker onPick={(p) => { setAccount(p); setPicking(false); }} onCancel={() => setPicking(false)} />
        ) : (
          <Row style={styles.verify}>
            <Muted style={{ flex: 1 }}>No account linked. You can link it now or later.</Muted>
            <Button small variant="secondary" icon={Link2} label="Link account" onPress={() => setPicking(true)} />
          </Row>
        )}
      </View>

      <View style={styles.actions}>
        <Button variant="ghost" label="Cancel" onPress={reset} style={styles.actionBtn} />
        <Button icon={Check} label={busy ? "Saving…" : "Add broker"} onPress={() => void save()} disabled={busy} style={styles.actionBtn} />
      </View>
    </Card>
  );
}

/** For a broker added without an app account. */
function LinkBrokerAccount({ brokerId, agency }: { brokerId: string; agency: string }) {
  const { act } = useDistribution();
  const [picking, setPicking] = useState(false);
  return picking ? (
    <View style={{ marginTop: 8 }}>
      <AccountPicker
        onCancel={() => setPicking(false)}
        onPick={(p) => confirmAction("Link account?", `${p.full_name || "This account"} will sign in as ${agency}.`, "Link",
          async () => { if (await act((api) => api.linkBrokerAccount(brokerId, p.id), "Account linked")) setPicking(false); })}
      />
    </View>
  ) : (
    <Row style={[styles.verify, { marginTop: 8 }]}>
      <Muted style={{ flex: 1, color: "#B45309" }}>No app account linked, so this broker cannot sign in yet.</Muted>
      <Button small variant="secondary" icon={Link2} label="Link account" onPress={() => setPicking(true)} />
    </Row>
  );
}

/** Opens an uploaded verification document through a link that expires after 10 minutes. */
function useOpenDocument() {
  const { run } = useDistribution();
  const [opening, setOpening] = useState<string | null>(null);
  const open = async (path: string) => {
    setOpening(path);
    const r = await run((api) => api.documentLink(path));
    setOpening(null);
    if (r.ok) void Linking.openURL(r.value);
    else notify("Could not open the document", r.error);
  };
  return { open, opening };
}

/** Opens links typed by applicants, but only real web links (never javascript: and the like). */
function openExternal(url: string) {
  const u = url.trim();
  const full = /^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(u) ? `https://${u}` : "";
  if (full) void Linking.openURL(full);
  else notify("Link not opened", "This is not a valid web address: " + u);
}

const fileKind = (path: string) => (/\.pdf$/i.test(path) ? "PDF document" : "Image");

/** A developer's self-registration, as LandTrack reviews it. */
function DeveloperApplicationCard({ developerId }: { developerId: string }) {
  const { state, act, busy } = useDistribution();
  const { open, opening } = useOpenDocument();
  const [note, setNote] = useState("");
  const d = state.developers.find((x) => x.id === developerId);
  if (!d) return null;
  const k = state.developerKyc.find((x) => x.developerId === developerId);
  const docsComplete = !!k?.ntnPath && !!k?.cnicPath;

  const approve = () => {
    if (!d.documentsVerified) {
      notify("Verify the documents first", "Open the NTN certificate and CNIC, check them, then switch on \"Documents verified\".");
      return;
    }
    confirmAction("Approve developer?", `${d.name} will be able to create projects and upload inventory.`, "Approve",
      () => void act((api) => api.reviewDeveloper(d.id, "approved", note), "Developer approved", "They can now create projects and upload inventory."));
  };
  const reject = () => {
    if (!note.trim()) {
      notify("Add a note", "Tell the developer what to fix so they can resubmit.");
      return;
    }
    confirmAction("Reject application?", d.name, "Reject",
      () => void act((api) => api.reviewDeveloper(d.id, "rejected", note), "Application rejected"));
  };

  return (
    <Card style={{ gap: 16, padding: 16 }}>
      <Row style={{ alignItems: "flex-start", gap: 12 }}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{d.name.trim().charAt(0).toUpperCase()}</Text></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.appName} numberOfLines={2}>{d.name}</Text>
          <Muted>{[d.city, d.country].filter(Boolean).join(", ") || "Location not given"}</Muted>
          {d.tagline ? <Muted style={{ marginTop: 2 }}>{d.tagline}</Muted> : null}
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <StatusBadge status={d.status} label="under review" />
          <Text style={styles.applied}>Applied {shortDate(d.appliedAt)}</Text>
        </View>
      </Row>

      <InfoGroup title="Company">
        <InfoRow label="NTN number" value={k?.licenseNo ?? ""} />
        {k?.address ? <InfoRow label="Address" value={k.address} /> : null}
        {d.website ? (
          <InfoRow label="Website" value={<Text style={styles.link} numberOfLines={1} onPress={() => openExternal(d.website)}>{d.website}</Text>} />
        ) : null}
      </InfoGroup>

      <InfoGroup title="Contact person">
        <InfoRow label="Name" value={[k?.contactName, k?.designation].filter(Boolean).join(" · ")} />
        <InfoRow label="Phone" value={k?.phone ? <Text style={styles.link} onPress={() => void Linking.openURL(`tel:${k.phone.replace(/[^\d+]/g, "")}`)}>{k.phone}</Text> : ""} />
        <InfoRow label="Email" value={k?.email ? <Text style={styles.link} onPress={() => void Linking.openURL(`mailto:${k.email}`)}>{k.email}</Text> : ""} />
      </InfoGroup>

      <View style={{ gap: 6 }}>
        <Text style={styles.groupTitle}>Verification documents</Text>
        <DocumentGrid>
          {([["NTN certificate", k?.ntnPath], ["CNIC (front and back)", k?.cnicPath]] as const).map(([title, path]) => (
            <DocumentTile
              key={title}
              title={title}
              ready={!!path}
              subtitle={path ? fileKind(path) : "Not uploaded"}
              actionLabel={path ? (opening === path ? "Opening…" : "View") : undefined}
              onAction={path ? () => void open(path) : undefined}
              disabled={!!opening}
            />
          ))}
        </DocumentGrid>
        {!docsComplete ? <Muted style={{ color: "#B45309" }}>Documents are missing. Ask the developer to resubmit, or reject with a note.</Muted> : null}
      </View>

      <Row style={styles.verify}>
        <View style={{ flex: 1 }}>
          <Text style={styles.verifyTitle}>Documents verified</Text>
          <Muted>I have checked the NTN certificate and CNIC against the details above.</Muted>
        </View>
        <Switch
          value={d.documentsVerified}
          disabled={busy || !docsComplete}
          onValueChange={(v) => { void act((api) => api.setDeveloperVerification(d.id, v)); }}
          trackColor={{ true: C.primary, false: "#D4D4E0" }}
        />
      </Row>

      <View style={{ gap: 6 }}>
        <Text style={styles.groupTitle}>Note to the developer</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Required when rejecting, e.g. “CNIC back side is missing.”"
          placeholderTextColor={C.faint}
          style={[styles.search, { minHeight: 72, textAlignVertical: "top" }]}
          multiline
        />
      </View>

      <View style={styles.actions}>
        <Button variant="danger" icon={X} label="Reject" onPress={reject} disabled={busy} style={styles.actionBtn} />
        <Button variant="success" icon={Check} label="Approve" onPress={approve} disabled={busy || !d.documentsVerified} style={styles.actionBtn} />
      </View>
      <View style={{ alignItems: "flex-end", marginTop: -8 }}>
        <RemoveApplication kind="developer" id={d.id} name={d.name} />
      </View>
    </Card>
  );
}

function DeveloperMembers({ developerId }: { developerId: string }) {
  const { state, act } = useDistribution();
  const { profiles, error } = useProfiles();
  const [linking, setLinking] = useState(false);
  const [query, setQuery] = useState("");
  const members = state.members.filter((m) => m.developerId === developerId);
  const byId = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles
      .filter((p) => !members.some((m) => m.userId === p.id))
      .filter((p) => !q || `${p.full_name ?? ""} ${p.company ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => Number(normalizeUserRole(b.role) === "real_estate_developer") - Number(normalizeUserRole(a.role) === "real_estate_developer"))
      .slice(0, 8);
  }, [profiles, members, query]);

  return (
    <Card style={{ gap: 6 }}>
      <Strong style={{ fontSize: 13 }}>App accounts that manage this developer</Strong>
      {members.length === 0 ? <Muted>No account linked yet. Link the developer's account so they see the Developer Dashboard.</Muted> : null}
      {members.map((m) => {
        const p = byId.get(m.userId);
        return (
          <Row key={m.userId} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.tdStrong}>{p?.full_name || "Member"}</Text>
              <Muted>{p?.company ?? m.userId}</Muted>
            </View>
            <TouchableOpacity
              accessibilityLabel="Remove access"
              onPress={() => confirmAction("Remove access?", `${p?.full_name ?? "This account"} will no longer manage this developer.`, "Remove", () =>
                void act((api) => api.removeDeveloperMember(developerId, m.userId)))}
            >
              <Trash2 size={16} color={C.faint} />
            </TouchableOpacity>
          </Row>
        );
      })}
      {linking ? (
        <View style={{ gap: 6 }}>
          <TextInput value={query} onChangeText={setQuery} placeholder="Search by name or company" placeholderTextColor={C.faint} style={styles.search} />
          {error ? <Muted style={{ color: "#B91C1C" }}>{error}</Muted> : null}
          {candidates.map((p) => (
            <TouchableOpacity
              key={p.id}
              style={styles.row}
              onPress={async () => {
                if (await act((api) => api.addDeveloperMember(developerId, p.id), "Account linked")) setLinking(false);
              }}
            >
              <Text style={styles.tdStrong}>{p.full_name || "Unnamed member"}</Text>
              <Muted>{[p.company, normalizeUserRole(p.role) === "real_estate_developer" ? "Developer" : p.role].filter(Boolean).join(" · ")}</Muted>
            </TouchableOpacity>
          ))}
          <Button small variant="ghost" label="Cancel" onPress={() => setLinking(false)} style={{ alignSelf: "flex-start" }} />
        </View>
      ) : (
        <Button small variant="secondary" icon={Link2} label="Link an account" onPress={() => setLinking(true)} style={{ alignSelf: "flex-start" }} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  bannerCard: { overflow: "hidden" },
  banner: { marginTop: -14, marginHorizontal: -14, marginBottom: 12 },
  iconBtn: { marginLeft: 10, width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  search: {
    backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "rgba(49,47,184,0.16)",
    paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: C.text,
  },
  row: { paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: C.border },
  label: { flex: 1, fontSize: 13, color: C.text },
  num: { width: 40, textAlign: "right", fontSize: 13, fontWeight: "700", color: C.text },
  val: { width: 70, textAlign: "right", fontSize: 13, color: C.muted },
  tr: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: C.border },
  td: { flex: 1, fontSize: 12, color: C.muted, textAlign: "right" },
  tdFirst: { flex: 1.4, textAlign: "left" },
  tdStrong: { fontSize: 13, color: C.text, fontWeight: "600" },
  verify: { backgroundColor: "#F8F8FC", borderRadius: 10, padding: 10, marginVertical: 4 },
  link: { color: C.primary, fontWeight: "600", fontSize: 13 },
  avatar: { width: 44, height: 44, borderRadius: 13, backgroundColor: C.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "700", color: C.primary },
  appName: { fontSize: 16, fontWeight: "700", color: C.text },
  applied: { fontSize: 11, color: C.faint },
  groupTitle: { fontSize: 11, fontWeight: "700", color: C.muted, letterSpacing: 0.6, textTransform: "uppercase" },
  verifyTitle: { fontSize: 13, fontWeight: "600", color: C.text },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  actionBtn: { flexGrow: 1, flexBasis: 140 },
  formGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  formCell: { flexGrow: 1, flexBasis: 220 },
});
