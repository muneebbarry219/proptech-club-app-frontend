import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FileSpreadsheet, FolderOpen, Upload, X } from "lucide-react-native";
import { CSV_TEMPLATE_HEADER, parseInventory } from "../../../features/distribution/csv";
import { money } from "../../../features/distribution/format";
import { pickInventoryFile } from "../../../features/distribution/inventoryFile";
import { shareText } from "../../../features/distribution/share";
import { useDistribution } from "../../../features/distribution/store";
import { Button, C, Card, DScreen, Empty, Muted, Row, Section, StatusBadge, Strong, notify } from "../../../features/distribution/ui";

export default function ImportInventoryScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const { state, run, busy } = useDistribution();
  const project = state.projects.find((p) => p.id === projectId);
  const [text, setText] = useState("");
  const [fileLabel, setFileLabel] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const parsed = useMemo(() => (text.trim() ? parseInventory(text) : null), [text]);
  const existingCodes = useMemo(
    () => new Set(state.units.filter((u) => u.projectId === projectId).map((u) => u.code)),
    [state.units, projectId],
  );

  if (!project) {
    return (
      <DScreen title="Upload inventory" backTo="/distribution/developer">
        <Empty title="Project not found" />
      </DScreen>
    );
  }

  const newCount = parsed ? parsed.rows.filter((r) => !existingCodes.has(r.code)).length : 0;

  const chooseFile = async () => {
    setPicking(true);
    try {
      const picked = await pickInventoryFile();
      if (!picked) return;
      setText(picked.text);
      setFileLabel(picked.sheetName ? `${picked.fileName} · sheet "${picked.sheetName}"` : picked.fileName);
    } catch (e: any) {
      notify("Could not read file", e?.message ?? "Please save the sheet as .xlsx or .csv and try again.");
    } finally {
      setPicking(false);
    }
  };

  const clear = () => {
    setText("");
    setFileLabel(null);
  };

  const doImport = async () => {
    if (!parsed) return;
    const result = await run((api) => api.importInventory(project.id, parsed.rows, "upload"));
    if (!result.ok) return notify("Import failed", result.error);
    const { created, updated, unchanged, conflicts } = result.value;
    notify(
      "Inventory imported",
      `${created} new · ${updated} updated · ${unchanged} unchanged` +
        (conflicts.length ? `\n\n${conflicts.length} conflict(s):\n${conflicts.map((c) => `${c.code}: ${c.message}`).join("\n")}` : ""),
    );
    router.back();
  };

  return (
    <DScreen eyebrow="Inventory upload" title={project.name} subtitle="Excel / CSV" backTo={`/distribution/developer/project/${project.id}`}>
      <Card style={{ gap: 8 }}>
        <Strong>How to upload</Strong>
        <Muted>1. Tap "Choose Excel / CSV file" and pick your inventory sheet (.xlsx, .xls or .csv). The first sheet with data is used.</Muted>
        <Muted>2. Or copy the table from Excel (including the header row) and paste it in the box below.</Muted>
        <Muted>3. Check the preview, then import. Existing unit codes are updated, new codes are added.</Muted>
        <Text style={styles.code}>{CSV_TEMPLATE_HEADER}</Text>
        <Muted>Required: unit_code, price_usd (the price in {project.currency}). Status: available, blocked, reserved or sold.</Muted>
        <Row style={{ flexWrap: "wrap" }}>
          <Button small variant="secondary" icon={FileSpreadsheet} label="Copy template" onPress={() => shareText("Inventory template", CSV_TEMPLATE_HEADER)} />
        </Row>
      </Card>

      <Button
        label={picking ? "Reading file…" : "Choose Excel / CSV file"}
        icon={FolderOpen}
        disabled={picking}
        onPress={chooseFile}
      />
      {fileLabel ? (
        <Row style={styles.fileChip}>
          <FileSpreadsheet size={16} color={C.primaryDark} />
          <Text style={styles.fileText} numberOfLines={1}>{fileLabel}</Text>
          <Button small variant="ghost" icon={X} label="Clear" onPress={clear} />
        </Row>
      ) : null}

      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (fileLabel) setFileLabel(null);
        }}
        multiline
        placeholder="…or paste inventory rows here"
        placeholderTextColor={C.faint}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {parsed ? (
        <Section title="Preview">
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <Strong>{parsed.rows.length} valid of {parsed.totalLines} rows</Strong>
              <Muted>{newCount} new · {parsed.rows.length - newCount} updates</Muted>
            </Row>
            {parsed.errors.length ? (
              <View style={styles.errors}>
                <Text style={styles.errorTitle}>{parsed.errors.length} row(s) will be skipped</Text>
                {parsed.errors.slice(0, 8).map((e) => (
                  <Text key={`${e.line}-${e.message}`} style={styles.errorText}>Line {e.line}: {e.message}</Text>
                ))}
              </View>
            ) : null}
            {parsed.rows.slice(0, 12).map((r) => (
              <Row key={r.code} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{r.code} {existingCodes.has(r.code) ? "· update" : "· new"}</Text>
                  <Muted>{r.tower} · fl {r.floor} · {r.unitType} · {r.areaSqm} m²</Muted>
                </View>
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <Text style={styles.rowTitle}>{money(r.priceUsd, project.currency)}</Text>
                  <StatusBadge status={r.status} />
                </View>
              </Row>
            ))}
            {parsed.rows.length > 12 ? <Muted style={{ marginTop: 6 }}>…and {parsed.rows.length - 12} more</Muted> : null}
          </Card>
          <Button label={busy ? "Uploading…" : `Import ${parsed.rows.length} units`} icon={Upload} disabled={!parsed.rows.length || busy} onPress={doImport} />
        </Section>
      ) : null}
    </DScreen>
  );
}

const styles = StyleSheet.create({
  fileChip: { backgroundColor: C.primarySoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, alignItems: "center" },
  fileText: { flex: 1, fontSize: 12, color: C.primaryDark, fontWeight: "600" },
  code: { fontSize: 11, color: C.primaryDark, backgroundColor: C.primarySoft, padding: 8, borderRadius: 8 },
  input: {
    minHeight: 160, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "rgba(49,47,184,0.16)",
    padding: 12, fontSize: 12, color: C.text, textAlignVertical: "top",
  },
  errors: { backgroundColor: "#FEF2F2", borderRadius: 10, padding: 10, marginTop: 8, gap: 2 },
  errorTitle: { fontSize: 12, color: "#B91C1C", fontWeight: "700" },
  errorText: { fontSize: 11, color: "#B91C1C" },
  row: { paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: C.border },
  rowTitle: { fontSize: 13, color: C.text, fontWeight: "600" },
});
