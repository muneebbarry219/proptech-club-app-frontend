import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ShieldAlert, ShieldCheck } from "lucide-react-native";
import { LEAD_PROTECTION_DAYS, normalizePhone, shortDate } from "../../features/distribution/format";
import { findProtectedLead } from "../../features/distribution/logic";
import { brokerProjects } from "../../features/distribution/selectors";
import { useDistribution } from "../../features/distribution/store";
import { PK_CITIES } from "../../features/distribution/types";
import { Button, Card, Chips, DScreen, Empty, Field, Muted, Row } from "../../features/distribution/ui";

export default function LeadFormScreen() {
  const { projectId } = useLocalSearchParams<{ projectId?: string }>();
  const router = useRouter();
  const { state, act, busy } = useDistribution();
  const actor = state.actor;
  const brokerId = actor?.role === "broker" ? actor.brokerId : null;
  const isAdmin = actor?.role === "admin";

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState<string>(brokerId ? state.brokers.find((b) => b.id === brokerId)?.city ?? "Karachi" : "Karachi");
  const [budget, setBudget] = useState("");
  const [interest, setInterest] = useState<string>(projectId ?? "");
  const [notes, setNotes] = useState("");

  if (!brokerId && !isAdmin) {
    return (
      <DScreen title="Register buyer">
        <Empty title="Not available" text="Only approved brokers and LandTrack can register buyers." />
      </DScreen>
    );
  }

  const projects = brokerId ? brokerProjects(state, brokerId) : state.projects.filter((p) => p.status === "active");
  const protectedBy = normalizePhone(phone).length >= 7 || email.includes("@")
    ? findProtectedLead(state, phone, email, brokerId)
    : undefined;

  const save = async () => {
    const ok = await act(
      (api) => api.registerLead({
        fullName, phone, email, city,
        budgetUsd: budget.trim() ? Number(budget.replace(/[^\d.]/g, "")) || null : null,
        interestProjectId: interest || null,
        notes,
      }),
      brokerId ? "Buyer registered" : "Lead captured",
      brokerId ? `This buyer is protected to you for ${LEAD_PROTECTION_DAYS} days.` : "Allocate it to a broker from the Leads tab.",
    );
    if (ok) {
      router.back();
    }
  };

  return (
    <DScreen eyebrow={brokerId ? "Buyer registration" : "Inbound lead"} title={brokerId ? "Register a buyer" : "Capture lead"} backTo={brokerId ? "/distribution/broker" : "/distribution/admin"}>
      <Card style={{ gap: 12 }}>
        <Field label="Buyer full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" />
        <Field label="Mobile / WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+92 3xx xxxxxxx" />
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <Muted>City</Muted>
        <Chips value={city} onChange={setCity} options={PK_CITIES.map((c) => ({ value: c, label: c }))} />
        <Field label="Budget (USD)" value={budget} onChangeText={setBudget} keyboardType="numeric" placeholder="e.g. 200000" />
        <Muted>Interested in</Muted>
        <Chips value={interest} onChange={setInterest} options={[{ value: "", label: "Not sure yet" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
        <Field label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="Purpose (investment / residence), preferred unit type, timeline…" />
      </Card>

      {protectedBy ? (
        <Card style={styles.blocked}>
          <Row><ShieldAlert size={16} color="#B91C1C" /><Text style={styles.blockedTitle}>Buyer already protected</Text></Row>
          <Muted>Registered by another broker until {shortDate(protectedBy.protectedUntil)}. You cannot register this buyer.</Muted>
        </Card>
      ) : brokerId ? (
        <Card style={styles.ok}>
          <Row><ShieldCheck size={16} color="#15803D" /><Text style={styles.okTitle}>Lead protection</Text></Row>
          <Muted>Once registered, no other broker can register this buyer (same mobile or email) for {LEAD_PROTECTION_DAYS} days.</Muted>
        </Card>
      ) : null}

      <Button label={busy ? "Saving…" : brokerId ? "Register buyer" : "Capture lead"} onPress={save} disabled={!!protectedBy || busy} />
    </DScreen>
  );
}

const styles = StyleSheet.create({
  blocked: { backgroundColor: "#FEF2F2", borderColor: "#FECACA", gap: 4 },
  blockedTitle: { fontSize: 13, fontWeight: "700", color: "#B91C1C" },
  ok: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0", gap: 4 },
  okTitle: { fontSize: 13, fontWeight: "700", color: "#15803D" },
});
