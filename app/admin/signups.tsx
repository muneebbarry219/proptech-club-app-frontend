import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Download, RefreshCw, Search } from "lucide-react-native";
import { useAuth } from "../../context/AuthContext";
import {
  categoryLabel, exportSignupsToExcel, formatDate, locationLabel, matchesSearch, summarize, verificationOf,
  type SignupRow,
} from "../../features/admin/signups";
import { Button, C, Card, DScreen, Empty, Muted, Stat, StatGrid, StatusBadge, Strong, notify } from "../../features/distribution/ui";

const PAGE = 50;

/** Admin only: every account that signed up, counted by category, with Excel export. */
export default function SignupsScreen() {
  const { apiFetch, isAuthenticated } = useAuth();
  const [rows, setRows] = useState<SignupRow[] | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await apiFetch("/rpc/admin_signup_report", { method: "POST", body: "{}" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const message: string = body?.message ?? "";
        if (/admin_signup_report/.test(message) && /find|exist/i.test(message)) {
          setError("The signups report isn't set up in the database yet. Run the migration 20261214000000_signup_category_and_report.sql in Supabase.");
        } else if (/only landtrack admins/i.test(message)) {
          setError("Only LandTrack admins can see signups.");
        } else {
          setError(message || "Could not load signups. Check your connection and try again.");
        }
        return;
      }
      setRows(Array.isArray(body) ? body : []);
    } catch {
      setError("Could not load signups. Check your connection and try again.");
    }
  }, [apiFetch]);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const summary = useMemo(() => summarize(rows ?? []), [rows]);
  const filtered = useMemo(
    () => (rows ?? []).filter((r) => (category === "all" || r.category === category) && matchesSearch(r, query)),
    [rows, category, query],
  );

  useEffect(() => setShown(PAGE), [category, query]);

  const exportExcel = async () => {
    if (!filtered.length) {
      notify("Nothing to export", "No signups match the current filter.");
      return;
    }
    setExporting(true);
    try {
      await exportSignupsToExcel(filtered);
    } catch (e) {
      notify("Export failed", e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <DScreen title="Signups" backTo="/home">
        <Empty title="Sign in required" text="Sign in with the LandTrack admin account to see signups." />
      </DScreen>
    );
  }

  if (error && !rows) {
    return (
      <DScreen eyebrow="LandTrack admin" title="Signups" backTo="/home">
        <Empty title="Signups unavailable" text={error} />
        <Button label="Try again" icon={RefreshCw} onPress={() => void refresh()} />
      </DScreen>
    );
  }

  if (!rows) {
    return (
      <DScreen eyebrow="LandTrack admin" title="Signups" backTo="/home">
        <View style={{ paddingVertical: 48 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </DScreen>
    );
  }

  const maxCount = Math.max(1, ...summary.categories.map((c) => c.count));
  const filterLabel = category === "all" ? "All signups" : categoryLabel(category);

  return (
    <DScreen
      eyebrow="LandTrack admin"
      title="Signups"
      subtitle={`${summary.total} accounts · by category`}
      backTo="/home"
      right={
        <Button
          label=""
          accessibilityLabel="Refresh"
          icon={RefreshCw}
          variant="onDark"
          small
          disabled={refreshing}
          onPress={() => void refresh()}
        />
      }
    >
      <StatGrid>
        <Stat label="Total signups" value={summary.total} />
        <Stat label="Last 7 days" value={summary.last7} tone="indigo" />
        <Stat label="Last 30 days" value={summary.last30} tone="blue" />
        <Stat label="Awaiting verification" value={summary.pendingVerification} tone="amber" />
      </StatGrid>

      <Card style={{ gap: 4 }}>
        <View style={st.cardHead}>
          <Strong>By category</Strong>
          {category !== "all" ? (
            <TouchableOpacity onPress={() => setCategory("all")} hitSlop={8}>
              <Text style={st.link}>Show all</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {summary.categories.map((c) => {
          const active = category === c.key;
          return (
            <TouchableOpacity
              key={c.key}
              onPress={() => setCategory(active ? "all" : c.key)}
              style={[st.catRow, active && st.catRowActive]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${c.label}: ${c.count} signups. ${active ? "Selected." : "Tap to filter."}`}
            >
              <View style={st.catTop}>
                <Text style={[st.catLabel, c.key === "incomplete" && { color: C.muted }]} numberOfLines={1}>{c.label}</Text>
                <Text style={st.catCount}>{c.count}</Text>
              </View>
              <View style={st.track}>
                <View style={[st.fill, { width: `${(c.count / maxCount) * 100}%` }, c.key === "incomplete" && { backgroundColor: C.faint }]} />
              </View>
            </TouchableOpacity>
          );
        })}
      </Card>

      <View style={st.toolbar}>
        <View style={st.search}>
          <Search size={16} color={C.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, email, company or phone"
            placeholderTextColor={C.faint}
            style={st.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <Button
          label={exporting ? "Exporting…" : "Export Excel"}
          icon={Download}
          onPress={() => void exportExcel()}
          disabled={exporting}
        />
      </View>

      <Muted>
        {filterLabel} · {filtered.length} {filtered.length === 1 ? "account" : "accounts"}. Export includes exactly this list.
      </Muted>

      {filtered.length === 0 ? (
        <Empty title="No signups found" text={query ? "Try a different search." : "No one has signed up in this category yet."} />
      ) : (
        filtered.slice(0, shown).map((r) => {
          const v = verificationOf(r);
          return (
            <Card key={r.user_id} style={{ gap: 6 }}>
              <View style={st.rowHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.name} numberOfLines={1}>{r.full_name || "No name yet"}</Text>
                  <Text style={st.sub} numberOfLines={1} selectable>{r.email}</Text>
                </View>
                <Text style={st.date}>{formatDate(r.signed_up_at)}</Text>
              </View>
              <Text style={st.sub} numberOfLines={2}>
                {[r.company, locationLabel(r.location), r.whatsapp].filter(Boolean).join(" · ") || "Profile not completed"}
              </Text>
              <View style={st.badges}>
                <StatusBadge status={r.category === "incomplete" ? "draft" : "new"} label={categoryLabel(r.category)} />
                {v ? <StatusBadge status={v.status} label={v.label} /> : null}
                {!r.email_confirmed ? <StatusBadge status="expired" label="Email not confirmed" /> : null}
              </View>
            </Card>
          );
        })
      )}

      {filtered.length > shown ? (
        <Button label={`Show ${Math.min(PAGE, filtered.length - shown)} more`} variant="secondary" onPress={() => setShown((n) => n + PAGE)} />
      ) : null}
    </DScreen>
  );
}

const st = StyleSheet.create({
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  link: { color: C.primary, fontFamily: "Outfit_600SemiBold", fontSize: 13 },
  catRow: { paddingVertical: 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 10, gap: 6 },
  catRowActive: { backgroundColor: C.primarySoft },
  catTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  catLabel: { flex: 1, fontSize: 14, color: C.text, fontFamily: "Outfit_500Medium" },
  catCount: { fontSize: 15, color: C.text, fontFamily: "Outfit_600SemiBold", fontVariant: ["tabular-nums"] },
  track: { height: 6, borderRadius: 3, backgroundColor: "#ECEBFA", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: C.primary },
  toolbar: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" },
  search: {
    flexGrow: 1, flexBasis: 240, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.border,
  },
  searchInput: { flex: 1, fontSize: 16, color: C.text, fontFamily: "Outfit_400Regular", paddingVertical: 10 },
  rowHead: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  name: { fontSize: 15, color: C.text, fontFamily: "Outfit_600SemiBold" },
  sub: { fontSize: 13, color: C.muted, fontFamily: "Outfit_400Regular" },
  date: { fontSize: 12, color: C.muted, fontFamily: "Outfit_500Medium" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
