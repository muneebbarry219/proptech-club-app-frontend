import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDistribution } from "../../../features/distribution/store";
import type { Currency } from "../../../features/distribution/types";
import { Button, Card, Chips, DScreen, Empty, Field, Muted, Strong, handled } from "../../../features/distribution/ui";

export default function ProjectFormScreen() {
  const { id, developerId: developerParam } = useLocalSearchParams<{ id?: string; developerId?: string }>();
  const router = useRouter();
  const { state, run, act, busy } = useDistribution();
  const existing = id ? state.projects.find((p) => p.id === id) : undefined;
  const developerId =
    existing?.developerId ??
    (state.actor?.role === "developer" ? state.actor.developerId : state.actor?.role === "admin" ? developerParam ?? null : null);

  const [name, setName] = useState(existing?.name ?? "");
  const [district, setDistrict] = useState(existing?.district ?? "");
  const [city, setCity] = useState(existing?.city ?? "");
  const [country, setCountry] = useState(existing?.country ?? "");
  const [handover, setHandover] = useState(existing?.handover ?? "");
  const [commission, setCommission] = useState(String(existing?.commissionRate ?? 4));
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? "USD");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [amenities, setAmenities] = useState(existing?.amenities.join(", ") ?? "");

  if (!developerId) {
    return (
      <DScreen title="New project" backTo="/distribution/developer">
        <Empty title="Not available" text="Projects are created from the Developer Dashboard, or by LandTrack for a developer." />
      </DScreen>
    );
  }

  const save = async () => {
    const input = {
      name,
      district: district.trim(),
      city: city.trim(),
      country: country.trim(),
      handover: handover.trim() || "TBC",
      commissionRate: Number(commission.replace(/[^\d.]/g, "")),
      // Only sent when it changes, so saving works before the currency migration is run.
      ...(currency !== (existing?.currency ?? "USD") ? { currency } : {}),
      description: description.trim(),
      amenities: amenities.split(",").map((a) => a.trim()).filter(Boolean),
    };
    if (existing) {
      if (await act((api) => api.updateProject(existing.id, input))) router.back();
      return;
    }
    const result = await run((api) => api.createProject(developerId, { ...input, status: "draft" }));
    if (handled(result) && result.ok) router.replace(`/distribution/developer/project/${result.value.id}` as any);
  };

  return (
    <DScreen eyebrow="Developer" title={existing ? "Edit project" : "New project"} backTo="/distribution/developer">
      <Card style={{ gap: 12 }}>
        <Field label="Project name" value={name} onChangeText={setName} placeholder="e.g. Caspian Bay Residences" />
        <Field label="District / area" value={district} onChangeText={setDistrict} placeholder="e.g. White City, Khatai" />
        <Field label="City" value={city} onChangeText={setCity} />
        <Field label="Country" value={country} onChangeText={setCountry} />
        <Field label="Expected handover" value={handover} onChangeText={setHandover} placeholder="e.g. Q4 2028" />
        <Strong>Price currency</Strong>
        <Chips value={currency} onChange={setCurrency} options={[{ value: "USD", label: "USD ($)" }, { value: "PKR", label: "PKR (Rs)" }]} />
        {existing && currency !== existing.currency ? (
          <Muted>Existing unit prices are not converted. Update them after changing the currency.</Muted>
        ) : null}
        <Field label="Broker commission (%)" value={commission} onChangeText={setCommission} keyboardType="numeric" hint={`Paid to the broker on each confirmed sale, % of the unit price in ${currency}.`} />
        <Field label="Description" value={description} onChangeText={setDescription} multiline />
        <Field label="Amenities" value={amenities} onChangeText={setAmenities} placeholder="Pool, Gym, Concierge" hint="Comma separated." />
      </Card>
      {!existing ? <Muted>New projects start as drafts with a default 20/80 plan. Publish once inventory is uploaded.</Muted> : null}
      <Button label={busy ? "Saving…" : existing ? "Save changes" : "Create project"} onPress={save} disabled={busy} />
    </DScreen>
  );
}
