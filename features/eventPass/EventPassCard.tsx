import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowRight, Pencil, Ticket } from "lucide-react-native";
import { useAuth } from "../../context/AuthContext";
import PassArtwork from "./PassArtwork";
import { passSubtitle } from "./layout";
import { type EventPass, fetchMyPass } from "./api";

interface Props {
  eventId: string;
  templateUrl: string | null;
  onRequireAuth: () => void;
}

/** Event page card that replaces "Register now" when the event offers an entry pass. */
export default function EventPassCard({ eventId, templateUrl, onRequireAuth }: Props) {
  const router = useRouter();
  const { user, apiFetch, isAuthenticated } = useAuth();
  const [pass, setPass] = useState<EventPass | null>(null);
  const [loading, setLoading] = useState(isAuthenticated);

  // Reload when the user comes back from the pass screen.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!isAuthenticated || !user) {
        setPass(null);
        setLoading(false);
        return;
      }
      void fetchMyPass(apiFetch, eventId, user.id)
        .then((row) => { if (active) setPass(row); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [apiFetch, eventId, isAuthenticated, user?.id]),
  );

  const openPassScreen = () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    router.push(`/events/pass/${eventId}` as any);
  };

  if (loading) {
    return <View style={[s.card, s.loading]}><ActivityIndicator color="#312FB8" /></View>;
  }

  if (pass) {
    return (
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.thumb}>
            <PassArtwork
              width={84}
              templateUrl={templateUrl}
              photoUri={pass.photo_url}
              name={pass.full_name}
              subtitle={passSubtitle(pass.designation, pass.company)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.kicker}>YOUR ENTRY PASS IS READY</Text>
            <Text style={s.name} numberOfLines={1}>{pass.full_name}</Text>
            <Text style={s.meta} numberOfLines={2}>{passSubtitle(pass.designation, pass.company)}</Text>
          </View>
        </View>
        <View style={s.actions}>
          <TouchableOpacity style={s.primarySmall} onPress={openPassScreen} activeOpacity={0.85}>
            <Text style={s.primarySmallText}>View & download</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.secondarySmall} onPress={openPassScreen} activeOpacity={0.85}>
            <Pencil size={14} color="#312FB8" />
            <Text style={s.secondarySmallText}>Edit details</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <TouchableOpacity onPress={openPassScreen} activeOpacity={0.88} style={s.ctaOuter}>
      <LinearGradient colors={["#312FB8", "#1B196A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.cta}>
        <View style={s.ctaIcon}><Ticket size={20} color="#FFF" strokeWidth={2} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.ctaTitle}>Your free entry pass</Text>
          <Text style={s.ctaText}>Add your photo and details to create your personal pass.</Text>
        </View>
      </LinearGradient>
      <View style={s.ctaButton}>
        <Text style={s.ctaButtonText}>Generate my pass</Text>
        <ArrowRight size={16} color="#1B196A" strokeWidth={2.4} />
      </View>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  card: { padding: 14, borderRadius: 16, backgroundColor: "#FFF", borderWidth: 1, borderColor: "rgba(49,47,184,0.14)" },
  loading: { height: 96, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  thumb: { borderRadius: 8, overflow: "hidden" },
  kicker: { color: "#067647", fontSize: 11, fontFamily: "Outfit_700Bold", letterSpacing: 0.4 },
  name: { color: "#1A1A2E", fontSize: 17, fontFamily: "Outfit_700Bold", marginTop: 4 },
  meta: { color: "#666", fontSize: 13, fontFamily: "Outfit_400Regular", marginTop: 2 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  primarySmall: { flex: 1, height: 44, borderRadius: 12, backgroundColor: "#312FB8", alignItems: "center", justifyContent: "center" },
  primarySmallText: { color: "#FFF", fontSize: 14, fontFamily: "Outfit_700Bold" },
  secondarySmall: {
    flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: "#B9B8E8",
    flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center",
  },
  secondarySmallText: { color: "#312FB8", fontSize: 14, fontFamily: "Outfit_700Bold" },
  ctaOuter: { borderRadius: 16, overflow: "hidden", backgroundColor: "#1B196A" },
  cta: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  ctaIcon: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center", justifyContent: "center",
  },
  ctaTitle: { color: "#FFF", fontSize: 17, fontFamily: "Outfit_700Bold" },
  ctaText: { color: "rgba(255,255,255,0.82)", fontSize: 13, fontFamily: "Outfit_400Regular", marginTop: 2 },
  ctaButton: {
    margin: 12, marginTop: 0, height: 46, borderRadius: 12, backgroundColor: "#FFF",
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center",
  },
  ctaButtonText: { color: "#1B196A", fontSize: 15, fontFamily: "Outfit_700Bold" },
});
