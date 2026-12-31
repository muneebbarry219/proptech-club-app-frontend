import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { CircleCheck, Ticket } from "lucide-react-native";
import { useAuth } from "../../context/AuthContext";
import { type EventPass, fetchMyPass } from "./api";

interface Props {
  eventId: string;
  onRequireAuth: () => void;
}

/** Button that takes the place of "Register now" when the event offers an entry pass. */
export default function EventPassCard({ eventId, onRequireAuth }: Props) {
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

  return (
    <View>
      {pass && !loading && (
        <View style={s.readyNote}>
          <CircleCheck size={16} color="#067647" strokeWidth={2.2} />
          <Text style={s.readyText}>Your entry pass is ready</Text>
        </View>
      )}
      <TouchableOpacity onPress={openPassScreen} style={s.btn} activeOpacity={0.85} disabled={loading}>
        <LinearGradient colors={["#312FB8", "#1B196A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btnGrad}>
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <View style={s.btnRow}>
              <Ticket size={18} color="#FFF" strokeWidth={2.1} />
              <Text style={s.btnText}>{pass ? "View my entry pass" : "Get your free entry pass"}</Text>
            </View>
          )}
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  readyNote: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: "#E1F5EE", borderRadius: 12, paddingVertical: 10, marginBottom: 10,
  },
  readyText: { color: "#085041", fontSize: 14, fontFamily: "Outfit_700Bold" },
  btn: { borderRadius: 14, overflow: "hidden" },
  btnGrad: { paddingVertical: 14, alignItems: "center", justifyContent: "center", minHeight: 52 },
  btnRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  btnText: { color: "#FFF", fontSize: 16, fontFamily: "Outfit_700Bold" },
});
