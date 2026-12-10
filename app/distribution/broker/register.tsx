import { useState } from "react";
import { useRouter } from "expo-router";
import { useDistribution } from "../../../features/distribution/store";
import { PK_CITIES, type PkCity } from "../../../features/distribution/types";
import { Button, Card, Chips, DScreen, Empty, Field, Muted, handled } from "../../../features/distribution/ui";

export default function BrokerRegisterScreen() {
  const router = useRouter();
  const { me, state, run, setActor, busy } = useDistribution();
  const [agency, setAgency] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState<PkCity>("Karachi");
  const [licenseNo, setLicenseNo] = useState("");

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
  if (me?.brokerId) {
    return (
      <DScreen title="Broker registration">
        <Empty title="You have already applied as a broker" text="Open the Broker Dashboard from the Distribution home screen." />
      </DScreen>
    );
  }

  const submit = async () => {
    const result = await run((api) => api.registerBroker({ agency, contactName, phone, email, city, licenseNo }));
    if (handled(result, "Application submitted", "LandTrack will verify your documents and approve your account.") && result.ok) {
      setActor({ role: "broker", brokerId: result.value.id });
      router.replace("/distribution/broker" as any);
    }
  };

  return (
    <DScreen eyebrow="Broker network · Pakistan" title="Broker registration">
      <Muted>Join LandTrack's authorised broker network to sell international projects to buyers in Pakistan, priced in USD.</Muted>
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
      <Button label={busy ? "Submitting…" : "Submit application"} onPress={submit} disabled={busy} />
    </DScreen>
  );
}
