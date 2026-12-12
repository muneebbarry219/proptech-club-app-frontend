import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Building2, RefreshCw, ShieldCheck, UserPlus, Users } from "lucide-react-native";
import { normalizeUserRole, useAuth } from "../../context/AuthContext";
import { relativeTime } from "../../features/distribution/format";
import { ProjectCover } from "../../features/distribution/ProjectGallery";
import { projectImages } from "../../features/distribution/projectImages";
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
  const pictured = (developerId: string) => state.projects.find((p) => p.developerId === developerId && projectImages(p).length > 0);
  const hasAnyRole = !!me && (me.isAdmin || myDevelopers.length > 0 || !!myBroker);

  return (
    <DScreen
      eyebrow="LandTrack · Property Distribution"
      title="Broker Distribution Platform"
      subtitle="International inventory → Pakistan broker network"
      backTo="/home"
      right={<Button small variant="onDark" icon={RefreshCw} label="" accessibilityLabel="Refresh" onPress={() => void refresh()} disabled={busy} />}
    >
      {error ? <Muted style={{ color: "#B45309" }}>Last refresh failed: {error}</Muted> : null}

      {me?.isAdmin ? (
        <RoleCard
          icon={ShieldCheck}
          title="LandTrack Admin Dashboard"
          text="Developers & projects, broker onboarding, access permissions, leads, pipeline, commissions, city reports."
          tag="Platform operator"
          onPress={() => enter({ role: "admin" }, "/distribution/admin")}
        />
      ) : null}

      {myDevelopers.map((d) => {
        const showcase = pictured(d.id);
        return (
        <Card key={d.id} onPress={() => enter({ role: "developer", developerId: d.id }, "/distribution/developer")}>
          {showcase ? <ProjectCover project={showcase} /> : null}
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
        );
      })}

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
              <Muted>Sell international projects to buyers in Pakistan, priced in USD.</Muted>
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
  roleIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: "center", justifyContent: "center" },
  tag: { fontSize: 11, color: C.primary, fontWeight: "600", marginTop: 1 },
  activityRow: { paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: C.border, gap: 2 },
  activityText: { fontSize: 13, color: C.text },
});
