import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "../../../context/AuthContext";
import { useDistribution } from "../../../features/distribution/store";
import { cityFromLocation, countryFromLocation } from "../../../features/distribution/format";
import { pickDocument, type PickedDocument } from "../../../features/distribution/documentFile";
import { Button, Card, DScreen, DocumentGrid, DocumentTile, Empty, Field, Muted, Strong, handled, notify } from "../../../features/distribution/ui";

function DocumentRow({
  label, file, uploaded, onPick,
}: { label: string; file: PickedDocument | null; uploaded: boolean; onPick: (f: PickedDocument) => void }) {
  const choose = async () => {
    try {
      const picked = await pickDocument();
      if (picked) onPick(picked);
    } catch (e) {
      notify("File not added", e instanceof Error ? e.message : String(e));
    }
  };
  const ready = !!file || uploaded;
  return (
    <DocumentTile
      title={label}
      ready={ready}
      subtitle={file ? `${file.name} · ${(file.bytes.length / 1024 / 1024).toFixed(1)} MB` : uploaded ? "Uploaded" : "PDF, JPG or PNG · up to 10 MB"}
      actionLabel={ready ? "Replace" : "Upload"}
      onAction={() => void choose()}
    />
  );
}

/**
 * Developer company registration. The company starts as "pending" and the
 * signed-in user becomes its owner. LandTrack verifies the documents and
 * approves it before projects can be listed. A rejected application can be
 * edited and sent again from here.
 */
export default function DeveloperRegisterScreen() {
  const router = useRouter();
  const { state, me, run, setActor, busy } = useDistribution();
  const { user, profile } = useAuth();
  // Opened as step 3 of signup: prefill from the new profile and return to home afterwards.
  const onboarding = useLocalSearchParams<{ onboarding?: string }>().onboarding === "1";

  // An application this user already sent (pending or rejected) is edited, not duplicated.
  const existing = state.developers.find((d) => d.createdBy === me?.userId);
  const kyc = existing ? state.developerKyc.find((k) => k.developerId === existing.id) : undefined;
  const linkedElsewhere = !existing && (me?.developerIds.length ?? 0) > 0;

  const [name, setName] = useState(existing?.name ?? profile?.company ?? "");
  const [country, setCountry] = useState(existing?.country ?? countryFromLocation(profile?.location));
  const [city, setCity] = useState(existing?.city ?? cityFromLocation(profile?.location));
  const [tagline, setTagline] = useState(existing?.tagline ?? "");
  const [website, setWebsite] = useState(existing?.website ?? "");
  const [contactName, setContactName] = useState(kyc?.contactName ?? profile?.full_name ?? "");
  const [designation, setDesignation] = useState(kyc?.designation ?? "");
  const [phone, setPhone] = useState(kyc?.phone ?? profile?.whatsapp ?? "");
  const [email, setEmail] = useState(kyc?.email ?? user?.email ?? "");
  const [licenseNo, setLicenseNo] = useState(kyc?.licenseNo ?? "");
  const [address, setAddress] = useState(kyc?.address ?? "");
  const [ntnFile, setNtnFile] = useState<PickedDocument | null>(null);
  const [cnicFile, setCnicFile] = useState<PickedDocument | null>(null);

  // One role per account: a broker account cannot also be a developer.
  if (me?.brokerId) {
    return (
      <DScreen title="Developer registration">
        <Empty
          title="This account is a broker account"
          text="It is registered in the broker network, so it cannot also register a developer company. Developers need their own account."
        />
      </DScreen>
    );
  }

  if (linkedElsewhere || (existing && (existing.status === "approved" || existing.status === "suspended"))) {
    return (
      <DScreen title="Developer registration">
        <Empty
          title="Your account already has a developer company"
          text="Open it from the Distribution home screen. To change verified company details, contact LandTrack."
        />
      </DScreen>
    );
  }

  const submit = async () => {
    const result = await run((api) =>
      api.registerDeveloper({
        name, country, city, tagline, website, contactName, designation, phone, email, licenseNo, address,
      }, { ntn: ntnFile, cnic: cnicFile }),
    );
    if (handled(result, existing ? "Application updated" : "Application submitted", "LandTrack will verify your company documents. You can list projects once your company is approved.") && result.ok) {
      setActor({ role: "developer", developerId: result.value });
      router.replace((onboarding ? "/home" : "/distribution/developer") as any);
    }
  };

  return (
    <DScreen
      eyebrow={onboarding ? "Step 3 of 3 · Verification" : "Developer network"}
      title={existing ? "Update your application" : "Register your company"}
      onBack={onboarding ? () => router.replace("/home" as any) : undefined}
    >
      <Muted>
        {onboarding
          ? "Your account is ready. Verify your company to list projects in Property Distribution. Until LandTrack approves it, the rest of the app works as normal."
          : "List your projects with LandTrack's authorised broker network in Pakistan. Your company is reviewed by LandTrack before projects go live."}
      </Muted>
      {existing?.status === "rejected" && kyc?.reviewNote ? (
        <Card style={{ gap: 4, borderColor: "#FCA5A5", borderWidth: 1 }}>
          <Strong>LandTrack's note</Strong>
          <Muted>{kyc.reviewNote}</Muted>
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <Strong>Company</Strong>
        <Field label="Company name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Country" value={country} onChangeText={setCountry} autoCapitalize="words" placeholder="e.g. United Arab Emirates" />
        <Field label="City" value={city} onChangeText={setCity} autoCapitalize="words" />
        <Field label="Short description" value={tagline} onChangeText={setTagline} placeholder="e.g. Waterfront residences in Dubai Marina" />
        <Field label="Website" value={website} onChangeText={setWebsite} keyboardType="url" autoCapitalize="none" placeholder="https://" />
        <Field label="Registered address" value={address} onChangeText={setAddress} multiline />
      </Card>

      <Card style={{ gap: 12 }}>
        <Strong>Contact person</Strong>
        <Field label="Full name" value={contactName} onChangeText={setContactName} autoCapitalize="words" />
        <Field label="Designation" value={designation} onChangeText={setDesignation} autoCapitalize="words" placeholder="e.g. Sales Director" />
        <Field label="Mobile / WhatsApp" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+971 5x xxx xxxx" />
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      </Card>

      <Card style={{ gap: 12 }}>
        <Strong>Verification</Strong>
        <Field label="NTN number" value={licenseNo} onChangeText={setLicenseNo} />
        <DocumentGrid>
          <DocumentRow label="NTN certificate" file={ntnFile} uploaded={!!kyc?.ntnPath} onPick={setNtnFile} />
          <DocumentRow label="CNIC (front and back)" file={cnicFile} uploaded={!!kyc?.cnicPath} onPick={setCnicFile} />
        </DocumentGrid>
      </Card>

      <Muted>Only you and LandTrack can see these verification details.</Muted>
      <Button
        label={busy ? "Submitting…" : existing ? "Resubmit for verification" : "Submit for verification"}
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
