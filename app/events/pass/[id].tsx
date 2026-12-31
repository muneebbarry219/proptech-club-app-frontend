import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, PixelRatio, Platform, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View, useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Camera, CheckCircle2, Download, ImagePlus, Share2, TriangleAlert } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";
import { useAuth } from "../../../context/AuthContext";
import { getAvatarUri } from "../../../utils/getAvatarUri";
import PassArtwork from "../../../features/eventPass/PassArtwork";
import { PASS_FIELD_MAX, PASS_WIDTH, passSubtitle } from "../../../features/eventPass/layout";
import {
  type EventPass, type PassEvent, fetchMyPass, fetchPassEvent, savePass, uploadPassPhoto,
} from "../../../features/eventPass/api";
import { passFileName, savePassImage, sharePassImage } from "../../../features/eventPass/exportPass";

type Notice = { kind: "success" | "error"; text: string } | null;

const isRemote = (uri: string) => /^https?:\/\//i.test(uri);

export default function EventPassScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, profile, apiFetch, getAccessToken, isAuthenticated } = useAuth();

  const [event, setEvent] = useState<PassEvent | null>(null);
  const [pass, setPass] = useState<EventPass | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [company, setCompany] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  // Phones save a capture of a full-size copy of the pass, drawn off screen.
  const captureRef = useRef<View>(null);
  const templateReady = useRef(false);
  const photoReady = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const nextEvent = await fetchPassEvent(apiFetch, isAuthenticated, id);
      setEvent(nextEvent);
      const existing = isAuthenticated && user ? await fetchMyPass(apiFetch, id, user.id) : null;
      setPass(existing);
      setFullName(existing?.full_name ?? profile?.full_name ?? "");
      setDesignation(existing?.designation ?? "");
      setCompany(existing?.company ?? profile?.company ?? "");
      setPhotoUri(existing?.photo_url ?? getAvatarUri(profile?.avatar_url, profile?.updated_at) ?? null);
    } catch (error) {
      console.warn("[EventPass] load error", error);
    } finally {
      setLoading(false);
    }
    // Profile values only seed the form once, so a profile refresh does not overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiFetch, id, isAuthenticated, user?.id]);

  useEffect(() => { void load(); }, [load]);

  const pickPhoto = async (fromCamera: boolean) => {
    setNotice(null);
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setNotice({ kind: "error", text: fromCamera ? "Allow camera access to take your photo." : "Allow photo access to choose your photo." });
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 };
    const result = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  };

  const waitForCaptureImages = async (uri: string) => {
    if (Platform.OS === "web") return;
    for (let tries = 0; tries < 50 && !(templateReady.current && photoReady.current === uri); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };

  const complete = !!photoUri && !!fullName.trim() && !!designation.trim() && !!company.trim();
  const subtitle = passSubtitle(designation, company);

  const saveAndDownload = async () => {
    if (!event || !user || !photoUri) return;
    if (!complete) {
      setNotice({ kind: "error", text: "Add your photo, name, designation and company first." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const photoUrl = isRemote(photoUri)
        ? photoUri
        : await uploadPassPhoto(apiFetch, getAccessToken, photoUri, user.id, event.id);
      const saved = await savePass(apiFetch, event.id, {
        fullName: fullName.trim(),
        designation: designation.trim(),
        company: company.trim(),
        photoUrl,
      });
      setPass(saved);

      await waitForCaptureImages(photoUri);
      const outcome = await savePassImage(
        { templateUrl: event.pass_template_url, photoUrl: photoUri, name: fullName, subtitle },
        captureRef,
        passFileName(event.title),
      );
      setNotice({
        kind: "success",
        text:
          outcome === "saved" ? "Your pass is saved to your photos. Show it at the entrance."
            : outcome === "shared" ? "Your pass is ready. Save it from the share menu."
              : "Your pass is downloaded. Show it at the entrance.",
      });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    if (!photoUri) return;
    setNotice(null);
    try {
      await waitForCaptureImages(photoUri);
      await sharePassImage(captureRef);
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "The pass could not be shared." });
    }
  };

  const header = (
    <View style={[s.header, { paddingTop: insets.top + 8 }]}>
      <TouchableOpacity
        style={s.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(`/events/${id}` as any))}
        accessibilityLabel="Back"
      >
        <ArrowLeft size={20} color="#312FB8" />
      </TouchableOpacity>
      <Text style={s.headerTitle} numberOfLines={1}>Your entry pass</Text>
      <View style={{ width: 40 }} />
    </View>
  );

  if (loading) {
    return <View style={s.screen}>{header}<View style={s.center}><ActivityIndicator color="#312FB8" size="large" /></View></View>;
  }

  if (!isAuthenticated || !user) {
    return (
      <View style={s.screen}>
        {header}
        <View style={s.center}>
          <Text style={s.emptyTitle}>Sign in to get your pass</Text>
          <Text style={s.emptyText}>Your free entry pass is linked to your PropTech Club account.</Text>
          <TouchableOpacity style={s.primary} onPress={() => router.push("/auth/sign-in" as any)}>
            <Text style={s.primaryText}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!event || !event.pass_enabled) {
    return (
      <View style={s.screen}>
        {header}
        <View style={s.center}>
          <Text style={s.emptyTitle}>Passes are not available</Text>
          <Text style={s.emptyText}>This event does not offer a digital entry pass.</Text>
        </View>
      </View>
    );
  }

  const previewWidth = Math.min(width - 48, 360);

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header}
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={s.eventTitle}>{event.title}</Text>
        <Text style={s.intro}>Fill in your details. Your pass updates as you type.</Text>

        <View style={s.previewWrap}>
          <View style={s.previewShadow}>
            <PassArtwork
              width={previewWidth}
              templateUrl={event.pass_template_url}
              photoUri={photoUri}
              name={fullName}
              subtitle={subtitle}
              showHints
            />
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.label}>Photo *</Text>
          <View style={s.photoRow}>
            <TouchableOpacity style={s.photoButton} onPress={() => pickPhoto(false)} activeOpacity={0.85}>
              <ImagePlus size={17} color="#312FB8" />
              <Text style={s.photoButtonText}>{photoUri ? "Change photo" : "Choose photo"}</Text>
            </TouchableOpacity>
            {Platform.OS !== "web" ? (
              <TouchableOpacity style={s.photoButton} onPress={() => pickPhoto(true)} activeOpacity={0.85}>
                <Camera size={17} color="#312FB8" />
                <Text style={s.photoButtonText}>Take photo</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <Text style={s.hint}>A clear, front-facing photo works best.</Text>

          <Field label="Name *" value={fullName} onChangeText={setFullName} placeholder="Full name" />
          <Field label="Designation *" value={designation} onChangeText={setDesignation} placeholder="e.g. Sales Director" />
          <Field label="Company *" value={company} onChangeText={setCompany} placeholder="Company name" />
        </View>

        {notice ? (
          <View style={[s.notice, notice.kind === "error" ? s.noticeError : s.noticeSuccess]}>
            {notice.kind === "error"
              ? <TriangleAlert size={16} color="#B42318" />
              : <CheckCircle2 size={16} color="#067647" />}
            <Text style={[s.noticeText, { color: notice.kind === "error" ? "#B42318" : "#067647" }]}>{notice.text}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[s.primary, (!complete || saving) && s.disabled]}
          disabled={!complete || saving}
          onPress={saveAndDownload}
          activeOpacity={0.85}
        >
          {saving ? <ActivityIndicator color="#FFF" /> : (
            <>
              <Download size={18} color="#FFF" />
              <Text style={s.primaryText}>{pass ? "Save & download again" : "Save & download pass"}</Text>
            </>
          )}
        </TouchableOpacity>

        {pass && Platform.OS !== "web" ? (
          <TouchableOpacity style={s.secondary} onPress={share} disabled={saving} activeOpacity={0.85}>
            <Share2 size={17} color="#312FB8" />
            <Text style={s.secondaryText}>Share pass</Text>
          </TouchableOpacity>
        ) : null}

        <Text style={s.footnote}>
          You can come back any time to change your details and download the pass again.
        </Text>
      </ScrollView>

      {Platform.OS !== "web" && photoUri ? (
        <View style={s.offscreen} pointerEvents="none">
          <PassArtwork
            ref={captureRef}
            width={PASS_WIDTH / PixelRatio.get()}
            templateUrl={event.pass_template_url}
            photoUri={photoUri}
            name={fullName}
            subtitle={subtitle}
            onTemplateLoad={() => { templateReady.current = true; }}
            onPhotoLoad={() => { photoReady.current = photoUri; }}
          />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Field({ label, ...props }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string }) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} placeholderTextColor="#AAA" maxLength={PASS_FIELD_MAX} autoCorrect={false} {...props} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8F8FC" },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12,
    backgroundColor: "#FFF", borderBottomWidth: 0.5, borderBottomColor: "rgba(49,47,184,0.1)",
  },
  back: { width: 40, height: 40, borderRadius: 12, backgroundColor: "#EEEDFE", alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, textAlign: "center", fontSize: 17, fontFamily: "Outfit_700Bold", color: "#1A1A2E" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 },
  emptyTitle: { fontSize: 18, fontFamily: "Outfit_700Bold", color: "#1A1A2E", textAlign: "center" },
  emptyText: { fontSize: 14, fontFamily: "Outfit_400Regular", color: "#666", textAlign: "center", marginBottom: 8 },
  content: { padding: 16, paddingBottom: 48, width: "100%", maxWidth: 560, alignSelf: "center" },
  eventTitle: { fontSize: 20, fontFamily: "Outfit_700Bold", color: "#1A1A2E" },
  intro: { fontSize: 13, fontFamily: "Outfit_400Regular", color: "#666", marginTop: 4 },
  previewWrap: { alignItems: "center", marginTop: 16 },
  previewShadow: {
    borderRadius: 14, overflow: "hidden",
    shadowColor: "#1B196A", shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  card: { marginTop: 18, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "#E1E1EA", backgroundColor: "#FFF" },
  label: { color: "#45455A", fontSize: 12, fontFamily: "Outfit_600SemiBold", marginBottom: 7, marginTop: 12 },
  hint: { color: "#888", fontSize: 12, fontFamily: "Outfit_400Regular", marginTop: 6 },
  photoRow: { flexDirection: "row", gap: 10 },
  photoButton: {
    flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: "#B9B8E8", backgroundColor: "#F4F3FF",
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
  },
  photoButtonText: { color: "#312FB8", fontSize: 13, fontFamily: "Outfit_700Bold" },
  input: {
    height: 48, borderRadius: 12, borderWidth: 1, borderColor: "#E1E1EA", backgroundColor: "#FFF",
    paddingHorizontal: 13, color: "#1A1A2E", fontSize: 14,
  },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 12, marginTop: 14, borderWidth: 1 },
  noticeError: { backgroundColor: "#FEF3F2", borderColor: "#FDA29B" },
  noticeSuccess: { backgroundColor: "#ECFDF3", borderColor: "#ABEFC6" },
  noticeText: { flex: 1, fontSize: 13, fontFamily: "Outfit_500Medium", lineHeight: 18 },
  primary: {
    height: 52, borderRadius: 14, backgroundColor: "#312FB8", flexDirection: "row", gap: 8,
    alignItems: "center", justifyContent: "center", marginTop: 18, paddingHorizontal: 20, alignSelf: "stretch",
  },
  primaryText: { color: "#FFF", fontSize: 15, fontFamily: "Outfit_700Bold" },
  secondary: {
    height: 48, borderRadius: 14, borderWidth: 1, borderColor: "#B9B8E8", backgroundColor: "#FFF",
    flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", marginTop: 10,
  },
  secondaryText: { color: "#312FB8", fontSize: 14, fontFamily: "Outfit_700Bold" },
  disabled: { opacity: 0.55 },
  footnote: { color: "#888", fontSize: 12, fontFamily: "Outfit_400Regular", textAlign: "center", marginTop: 14 },
  offscreen: { position: "absolute", left: -10000, top: 0 },
});
