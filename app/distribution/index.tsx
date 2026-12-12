import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Building2, RefreshCw, ShieldCheck, UserPlus, Users } from "lucide-react-native";
import { normalizeUserRole, useAuth } from "../../context/AuthContext";
import { moneyCompact, relativeTime } from "../../features/distribution/format";
import { CoverPill, ProjectCover } from "../../features/distribution/media";
import type { Project } from "../../features/distribution/types";
import { useDistribution } from "../../features/distribution/store";
import type { Actor } from "../../features/distribution/types";
import { Button, C, Card, DScreen, Muted, Row, Section, StatusBadge, Strong } from "../../features/distribution/ui";

export default function DistributionHub() {
  const router = useRouter();
  const { profile } = useAuth();
  const { state, me, setActor, refresh, busy, error } = useDistribution();
  const role = normalizeUserRole(profile?.role);

  const enter = (actor: Actor, route: string) => {
    setActor(actor);
    router.push(route as any);
  };

  const myDevelopers = state.developers.filter((d) => me?.developerIds.includes(d.id));
  const myBroker = me?.brokerId ? state.brokers.find((b) => b.id === me.brokerId) : undefined;
  const hasAnyRole = !!me && (me.isAdmin || myDevelopers.length > 0 || !!myBroker);

  // Projects this user can open: live projects for brokers, their own (or all, for admins) otherwise.
  const featured = state.projects.filter((p) =>
    p.status === "active"
      ? !!me && (me.isAdmin || me.developerIds.includes(p.developerId) || (!!myBroker && state.access.some((a) => a.brokerId === myBroker.id && a.projectId === p.id)))
      : p.status === "draft" && !!me && (me.isAdmin || me.developerIds.includes(p.developerId)));
  const availableUnits = state.units.filter((u) => u.status === "available" && featured.some((p) => p.id === u.projectId)).length;
  const openProject = (p: Project) => {
    if (myBroker && p.status === "active" && state.access.some((a) => a.brokerId === myBroker.id && a.projectId === p.id)) {
      return enter({ role: "broker", brokerId: myBroker.id }, `/distribution/project/${p.id}`);
    }
    if (me?.developerIds.includes(p.developerId)) return enter({ role: "developer", developerId: p.developerId }, `/distribution/developer/project/${p.id}`);
    if (me?.isAdmin) return enter({ role: "admin" }, `/distribution/developer/project/${p.id}`);
  };
  const fromPrice = (p: Project) => {
    const prices = state.units.filter((u) => u.projectId === p.id && u.status === "available").map((u) => u.priceUsd);
    return prices.length ? moneyCompact(Math.min(...prices), p.currency) : null;
  };

  return (
    <DScreen
      eyebrow="LandTrack · Property Distribution"
      title="Broker Distribution Platform"
      subtitle="Developers · brokers · live inventory"
      backTo="/home"
      right={<Button small variant="onDark" icon={RefreshCw} label="" accessibilityLabel="Refresh" onPress={() => void refresh()} disabled={busy} />}
    >
      {error ? <Muted style={{ color: "#B45309" }}>Last refresh failed: {error}</Muted> : null}

      <LinearGradient colors={["#1B196A", "#312FB8", "#5B4FE0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={styles.heroGlow} pointerEvents="none" />
        <Text style={styles.heroEyebrow}>PROPERTY DISTRIBUTION</Text>
        <Text style={styles.heroTitle}>Verified projects.{"\n"}Live inventory. One broker network.</Text>
        <Text style={styles.heroText}>Developers list units and payment plans; approved brokers reserve for their buyers with lead protection.</Text>
        {featured.length ? (
          <Row style={{ gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            <CoverPill>{featured.length} project{featured.length === 1 ? "" : "s"}</CoverPill>
            <CoverPill>{availableUnits} units available</CoverPill>
          </Row>
        ) : null}
      </LinearGradient>

      {featured.length ? (
        <Section title="Projects">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 4 }}>
            {featured.map((p) => {
              const price = fromPrice(p);
              return (
                <TouchableOpacity key={p.id} activeOpacity={0.9} onPress={() => openProject(p)} accessibilityLabel={`Open ${p.name}`}>
                  <ProjectCover project={p} height={170} radius={18} style={{ width: 260 }}>
                    {p.status === "draft" ? <CoverPill tone="light">Draft</CoverPill> : null}
                    <Text style={styles.featuredTitle} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.featuredSub} numberOfLines={1}>
                      {[price ? `from ${price}` : null, p.district || p.city].filter(Boolean).join(" · ")}
                    </Text>
                  </ProjectCover>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Section>
      ) : null}

      {me?.isAdmin ? (
        <RoleCard
          icon={ShieldCheck}
          title="LandTrack Admin Dashboard"
          text="Developers & projects, broker onboarding, access permissions, leads, pipeline, commissions, city reports."
          tag="Platform operator"
          onPress={() => enter({ role: "admin" }, "/distribution/admin")}
        />
      ) : null}

      {myDevelopers.map((d) => (
        <Card key={d.id} onPress={() => enter({ role: "developer", developerId: d.id }, "/distribution/developer")}>
          <Row>
            <View style={styles.roleIcon}><Building2 size={18} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Strong>Developer Dashboard</Strong>
              <Text style={styles.tag}>{d.name}</Text>
            </View>
            <StatusBadge status={d.status} label={d.status === "pending" ? "under review" : d.status} />
          </Row>
          <Muted style={{ marginTop: 8 }}>
            {d.status === "approved"
              ? "Projects, unit inventory, pricing & payment plans, broker sharing, reservation approvals."
              : d.status === "pending"
                ? "LandTrack is verifying your company. You can list projects once it is approved."
                : d.status === "rejected"
                  ? "Your application needs changes. Open to see LandTrack's note and resubmit."
                  : "Your company is suspended. Contact LandTrack."}
          </Muted>
        </Card>
      ))}

      {myBroker ? (
        <Card onPress={() => enter({ role: "broker", brokerId: myBroker.id }, "/distribution/broker")}>
          <Row>
            <View style={styles.roleIcon}><Users size={18} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Strong>Broker Dashboard</Strong>
              <Text style={styles.tag}>{myBroker.agency} · {myBroker.city}</Text>
            </View>
            <StatusBadge status={myBroker.status} />
          </Row>
          <Muted style={{ marginTop: 8 }}>Authorised projects, unit details, buyer registration with lead protection, reservations, commission.</Muted>
        </Card>
      ) : null}

      {!me?.isAdmin && myDevelopers.length === 0 && !myBroker ? (
        <Card>
          <Row style={{ marginBottom: 8 }}>
            <View style={styles.roleIcon}><Building2 size={18} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Strong>Are you a developer?</Strong>
              <Muted>Register your company to list international projects with LandTrack's broker network.</Muted>
            </View>
          </Row>
          <Button
            label="Register your company"
            icon={Building2}
            variant={role === "real_estate_developer" ? "primary" : "secondary"}
            onPress={() => router.push("/distribution/developer/register" as any)}
          />
        </Card>
      ) : null}

      {!myBroker && !me?.isAdmin && myDevelopers.length === 0 && role !== "real_estate_developer" ? (
        <Card>
          <Row style={{ marginBottom: 8 }}>
            <View style={styles.roleIcon}><UserPlus size={18} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Strong>Join the broker network</Strong>
              <Muted>Sell property projects to buyers in Pakistan, in USD or PKR.</Muted>
            </View>
          </Row>
          <Button label="Apply as a broker" icon={UserPlus} onPress={() => router.push("/distribution/broker/register" as any)} />
        </Card>
      ) : null}

      {hasAnyRole ? (
        <Section title="Recent activity">
          <Card>
            {state.activity.length === 0 ? (
              <Muted>No activity yet. Reservations, sales, uploads and lead registrations appear here.</Muted>
            ) : (
              state.activity.slice(0, 12).map((a) => (
                <View key={a.id} style={styles.activityRow}>
                  <Text style={styles.activityText}>{a.message}</Text>
                  <Muted>{a.actor ? `${a.actor} · ` : ""}{relativeTime(a.at)}</Muted>
                </View>
              ))
            )}
          </Card>
        </Section>
      ) : null}
    </DScreen>
  );
}

function RoleCard({
  icon: Icon, title, text, tag, onPress,
}: { icon: typeof Users; title: string; text: string; tag?: string; onPress: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row>
        <View style={styles.roleIcon}><Icon size={18} color={C.primary} /></View>
        <View style={{ flex: 1 }}>
          <Strong>{title}</Strong>
          {tag ? <Text style={styles.tag}>{tag}</Text> : null}
        </View>
      </Row>
      <Muted style={{ marginTop: 8 }}>{text}</Muted>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 22, padding: 20, gap: 8, overflow: "hidden" },
  heroGlow: {
    position: "absolute", width: 220, height: 220, borderRadius: 110, right: -60, top: -80,
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  heroEyebrow: { color: "rgba(255,255,255,0.7)", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  heroTitle: { color: "#fff", fontSize: 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.3 },
  heroText: { color: "rgba(255,255,255,0.82)", fontSize: 13, lineHeight: 19 },
  featuredTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  featuredSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "500" },
  roleIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: "center", justifyContent: "center" },
  tag: { fontSize: 11, color: C.primary, fontWeight: "600", marginTop: 1 },
  activityRow: { paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: C.border, gap: 2 },
  activityText: { fontSize: 13, color: C.text },
});
