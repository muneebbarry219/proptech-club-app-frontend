import { StyleSheet, Text, View } from "react-native";
import { Copy } from "lucide-react-native";
import { SUPABASE_URL } from "../../../constants/supabase";
import { developerProjects } from "../../../features/distribution/selectors";
import { shareText } from "../../../features/distribution/share";
import { useDistribution } from "../../../features/distribution/store";
import { Button, C, Card, DScreen, Empty, Muted, Row, Section, Strong } from "../../../features/distribution/ui";

const ENDPOINT = `${SUPABASE_URL}/rest/v1/rpc/dist_import_inventory`;

const REQUEST_EXAMPLE = `POST ${ENDPOINT}
apikey: <Supabase anon key>
Authorization: Bearer <access token of a developer account>
Content-Type: application/json

{
  "p_project_id": "<project id>",
  "p_source": "api",
  "p_rows": [
    { "code": "A-902", "price_usd": 214500, "status": "sold",
      "tower": "A", "floor": 9, "unit_type": "2BR", "bedrooms": 2,
      "area_sqm": 96, "view": "Sea", "external_ref": "ERP-A902" }
  ]
}`;

const RESPONSE_EXAMPLE = `{ "created": 0, "updated": 1, "unchanged": 0,
  "conflicts": [ { "code": "B-703",
    "message": "Kept \\"blocked\\": the platform holds an open reservation/sale; source says \\"available\\"." } ] }`;

export default function IntegrationScreen() {
  const { state } = useDistribution();
  const developerId = state.actor?.role === "developer" ? state.actor.developerId : null;
  const projects = developerId ? developerProjects(state, developerId) : [];

  if (!developerId) {
    return (
      <DScreen title="API integration" backTo="/distribution/developer">
        <Empty title="Developer access needed" text="Open this screen from your Developer Dashboard." />
      </DScreen>
    );
  }

  return (
    <DScreen eyebrow="Inventory integration" title="Developer system sync" backTo="/distribution/developer">
      <Card style={{ gap: 6 }}>
        <Strong>Excel / CSV upload</Strong>
        <Muted>Export inventory from your system and upload it per project. Units are matched by unit code: new codes are added, existing ones updated.</Muted>
        <Strong style={{ marginTop: 8 }}>API sync</Strong>
        <Muted>Your inventory system can send the same rows directly. The same rules apply as for the upload:</Muted>
        <Muted>• Your system is the source of truth for price and status.</Muted>
        <Muted>• A unit with an open reservation or sale on LandTrack keeps its status and is returned as a conflict, so a broker's booking is never overwritten.</Muted>
        <Muted>• Up to 5,000 units per call.</Muted>
      </Card>

      <Section title="Request">
        <Text style={styles.code} selectable>{REQUEST_EXAMPLE}</Text>
        <Button small variant="secondary" icon={Copy} label="Copy endpoint" onPress={() => shareText("Inventory sync endpoint", ENDPOINT)} />
      </Section>
      <Section title="Response">
        <Text style={styles.code} selectable>{RESPONSE_EXAMPLE}</Text>
      </Section>

      <Section title="Your project IDs">
        {projects.length === 0 ? (
          <Empty title="No projects yet" text="Create a project first." />
        ) : (
          <Card>
            {projects.map((p) => (
              <Row key={p.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Strong style={{ fontSize: 13 }}>{p.name}</Strong>
                  <Text style={styles.id} selectable>{p.id}</Text>
                </View>
                <Button small variant="ghost" icon={Copy} label="Copy" onPress={() => shareText(p.name, p.id)} />
              </Row>
            ))}
          </Card>
        )}
        <Muted>
          The call runs with the permissions of the developer account whose token is used. For an unattended server-to-server
          connection, LandTrack sets up a dedicated integration account for your company.
        </Muted>
      </Section>
    </DScreen>
  );
}

const styles = StyleSheet.create({
  code: {
    fontSize: 11, color: "#E0E7FF", backgroundColor: "#1B196A", padding: 12, borderRadius: 12,
    fontFamily: "monospace",
  },
  row: { paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: C.border },
  id: { fontSize: 11, color: C.muted, fontFamily: "monospace", marginTop: 2 },
});
