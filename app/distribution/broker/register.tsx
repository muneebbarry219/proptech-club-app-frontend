import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "../../../context/AuthContext";
import { useDistribution } from "../../../features/distribution/store";
import { cityFromLocation } from "../../../features/distribution/format";
import { PK_CITIES, type PkCity } from "../../../features/distribution/types";
import { Button, Card, Chips, DScreen, Empty, Field, Muted, Strong, handled, notify } from "../../../features/distribution/ui";

export default function BrokerRegisterScreen() {
  const router = useRouter();
  const { me, state, run, setActor, busy } = useDistribution();
  const { user, profile } = useAuth();
  // Opened as step 3 of signup: prefill from the new profile and return to home afterwards.
  const onboarding = useLocalSearchParams<{ onboarding?: string }>().onboarding === "1";
  // Brokers who signed up in the app are added to the network automatically as
  // pending. They complete (or, after a rejection, correct) that application here.
  const own = me?.brokerId ? state.brokers.find((b) => b.id === me.brokerId) : undefined;
  const editing = !!own && (own.status === "pending" || own.status === "rejected");
  const startCity = own?.city || cityFromLocation(profile?.location);

  const [agency, setAgency] = useState(own?.agency ?? profile?.company ?? "");
  const [contactName, setContactName] = useState(own?.contactName || profile?.full_name || "");
  const [phone, setPhone] = useState(own?.phone || profile?.whatsapp || "");
  const [email, setEmail] = useState(own?.email || user?.email || "");
  const [city, setCity] = useState<PkCity>((PK_CITIES as string[]).includes(startCity) ? (startCity as PkCity) : "Karachi");
  const [licenseNo, setLicenseNo] = useState(own?.licenseNo ?? "");

  // One role per account: a developer account cannot also be a broker.
  if (me?.developerIds.length) {
    const company = state.developers.find((d) => me.developerIds.includes(d.id));
    return (
      <DScreen title="Broker registration">
        <Empty
          title="This account is a developer account"
          text={`It is registered as ${company ? company.name : "a developer company"}, so it cannot also apply as a broker. Brokers need their own account.`}
        />
      </DScreen>
    );
  }
  if (me?.brokerId && !editing) {
    return (
      <DScreen title="Broker registration">
        <Empty title="You have already applied as a broker" text="Open the Broker Dashboard from the Distribution home screen." />
      </DScreen>
    );
  }

  const submit = async () => {
    const result = await run((api) => api.registerBroker({ agency, contactName, phone, email, city, licenseNo }));
    if (handled(result, editing ? "Application updated" : "Application submitted", "LandTrack will verify your details and approve your account.") && result.ok) {
      setActor({ role: "broker", brokerId: result.value.id });
      router.replace((onboarding ? "/home" : "/distribution/broker") as any);
    }
  };

  return (
    <DScreen
      eyebrow={onboarding ? "Step 3 of 3 · Verification" : "Broker network · Pakistan"}
      title={editing ? "Complete your broker application" : "Broker registration"}
      onBack={onboarding ? () => router.replace("/home" as any) : undefined}
    >
      {editing ? (
        <Card style={{ gap: 4 }}>
          <Strong>{own?.status === "rejected" ? "Your application needs changes" : "You're already in the broker network"}</Strong>
          <Muted>
            {own?.status === "rejected"
              ? "Correct your details and send the application again."
              : "Your account was added as a pending broker when you signed up. Check your details below so LandTrack can approve you."}
          </Muted>
        </Card>
      ) : null}
      <Muted>
        {onboarding
          ? "Your account is ready. Apply to the broker network to sell projects in Property Distribution. Until LandTrack approves you, the rest of the app works as normal."
          : "Join LandTrack's authorised broker network to sell international projects to buyers in Pakistan, priced in USD."}
      </Muted>
      <Card style={{ gap: 12 }}>
        <Field label="Agency / company name" value={agency} onChangeText={setAgency} autoCapitalize="words" />
        <Field label="Contact person" value={contactName} onChangeText={setContactName} autoCapitalize="words" />
        <Field label="Mobile / WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+92 3xx xxxxxxx" />
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <Muted>City</Muted>
        <Chips<PkCity> value={city} onChange={setCity} options={PK_CITIES.map((c) => ({ value: c, label: c }))} />
        <Field label="Registration / license / CNIC no." value={licenseNo} onChangeText={setLicenseNo} hint="Used by LandTrack to verify your agency." />
      </Card>
      <Muted>LandTrack will contact you to collect your agency registration and CNIC copies before approving the account.</Muted>
      <Button
        label={busy ? "Submitting…" : editing ? "Save and send for approval" : "Submit application"}
        onPress={submit}
        disabled={busy}
      />
      {onboarding ? (
        <Button
          label="Do this later"
          variant="ghost"
          onPress={() => {
            notify("Verification skipped for now", "Finish it any time from Property Distribution on the home screen.");
            router.replace("/home" as any);
          }}
        />
      ) : null}
    </DScreen>
  );
}
