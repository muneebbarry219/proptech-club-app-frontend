import { useEffect, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Image as ExpoImage } from "expo-image";
import { ArrowRight, Building2, CalendarDays, MapPin, PenLine, Ticket, UserPlus, Users } from "lucide-react-native";
import { useAuth } from "../context/AuthContext";
import AppShell from "../components/layout/AppShell";
import AuthRequiredModal from "../components/modals/AuthRequiredModal";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../constants/supabase";
import { getArticleCoverUrl } from "../utils/getArticleCoverUrl";
import { type PassEvent, fetchUpcomingPassEvent } from "../features/eventPass/api";

const HERO_IMAGE = "https://images.unsplash.com/photo-1571917687771-094c2a557ed4?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&q=80&w=1080";
const DISTRIBUTION_IMAGE = require("../assets/distribution/projects/grove-residency/photo-tower-aerial.jpg");
const ADMIN_USER_ID = "59a93ce0-0570-4f71-897a-162b72decf7e";
// Signed-in greeting card: the same height as the Property Distribution card.
const GREETING_CARD_HEIGHT = 104;

interface ArticleInsight {
  id: string;
  label: string;
  text: string;
  source: string;
  image: string;
  body: string;
  excerpt?: string | null;
  publishedAt?: string;
  isDbArticle?: boolean;
}

const ACTION_CARDS: Array<{
  label: string;
  title: string;
  route: string;
  Icon: typeof CalendarDays;
}> = [
    { label: "Plan your next meetup", title: "Upcoming Events", route: "/events", Icon: CalendarDays },
    { label: "Grow your network", title: "Connect Members", route: "/members", Icon: Users },
  ];

function passEventDates(event: PassEvent) {
  const start = new Date(event.event_date);
  const end = event.end_date ? new Date(event.end_date) : null;
  const long: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  if (!end || end.toDateString() === start.toDateString()) return start.toLocaleDateString("en-GB", long);
  return `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${end.toLocaleDateString("en-GB", long)}`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "GOOD MORNING";
  if (hour < 17) return "GOOD AFTERNOON";
  return "GOOD EVENING";
}

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { profile, isAuthenticated, user, apiFetch } = useAuth();
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [insights, setInsights] = useState<ArticleInsight[]>([]);
  const [passEvent, setPassEvent] = useState<PassEvent | null>(null);
  const showGreeting = isAuthenticated && !!profile;
  const isAdmin = isAuthenticated && user?.id === ADMIN_USER_ID;
  // Property distribution module: platform admin, developers and brokers only.
  const canUseDistribution =
    isAdmin || profile?.role === "real_estate_developer" || profile?.role === "broker_consultant";

  const contentWidth = Math.max(width - 32, 0);
  const actionCardWidth = (contentWidth - 12) / 2;
  const compactScreen = width < 390;
  const heroHeight = width < 360 ? 172 : width < 420 ? 184 : 196;
  const heroTitleSize = width < 360 ? 21 : width < 420 ? 23 : 25;
  const heroTitleLineHeight = width < 360 ? 27 : width < 420 ? 29 : 32;
  const heroSubtitleSize = width < 360 ? 13 : 14;
  const heroSubtitleLineHeight = width < 360 ? 16 : 17;
  const actionTitleFontSize = width < 360 ? 12 : width < 390 ? 13 : width < 420 ? 14 : 17;
  const actionTitleLineHeight = width < 360 ? 16 : width < 390 ? 17 : width < 420 ? 18 : 21;

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/articles?is_published=eq.true&order=published_at.desc&limit=6&select=id,title,excerpt,body,cover_url,tags,published_at,profiles!author_id(full_name)`,
          {
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            },
          }
        );

        if (!res.ok) {
          if (active) setInsights([]);
          return;
        }
        const rows = await res.json();
        if (!active || !Array.isArray(rows)) return;

        if (!rows.length) {
          setInsights([]);
          return;
        }

        setInsights(
          rows.map((article: any) => ({
            id: article.id,
            label:
              article.tags?.[0]?.toUpperCase() ||
              `ARTICLE | ${new Date(article.published_at).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
              }).toUpperCase()}`,
            text: article.title,
            excerpt: article.excerpt ?? null,
            source: article.profiles?.full_name ?? "PropTech Club",
            image: getArticleCoverUrl(article.cover_url) || HERO_IMAGE,
            body: article.body ?? article.excerpt ?? article.title,
            publishedAt: article.published_at,
            isDbArticle: true,
          }))
        );
      } catch (error) {
        console.warn("[Home] articles load error", error);
        if (active) setInsights([]);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // The next event with a free entry pass, for the convention card.
  useEffect(() => {
    let active = true;
    fetchUpcomingPassEvent(apiFetch, isAuthenticated)
      .then((event) => { if (active) setPassEvent(event); })
      .catch(() => { if (active) setPassEvent(null); });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user?.id]);

  const handleProtectedPress = (route: string) => {
    if (!isAuthenticated && route !== "/events") {
      setShowAuthPrompt(true);
      return;
    }
    router.push(route as any);
  };

  return (
    <AppShell>
      {/* The whole page scrolls, so the cards never leave the articles without room. */}
      <ScrollView style={s.screen} contentContainerStyle={s.screenContent} showsVerticalScrollIndicator={false}>
        <View style={[s.heroBanner, { height: showGreeting ? GREETING_CARD_HEIGHT : heroHeight }]}>
          <ExpoImage source={{ uri: HERO_IMAGE }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <LinearGradient
            colors={["rgba(27,25,106,0.88)", "rgba(49,47,184,0.78)", "rgba(120,60,200,0.72)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={[s.heroContent, showGreeting && s.heroContentCompact]}>
            {showGreeting && profile ? (
              <>
                <Text style={s.heroEyebrow}>{greeting()}</Text>
                <Text style={s.greetingName} numberOfLines={1}>
                  {profile.full_name}
                </Text>
                <Text style={s.greetingSubtitle} numberOfLines={2}>
                  Step into the region's most connected real estate, capital and technology network.
                </Text>
              </>
            ) : (
              <>
                <Text style={s.heroEyebrow}></Text>
                <Text style={[s.heroTitle, { fontSize: heroTitleSize, lineHeight: heroTitleLineHeight }]} numberOfLines={2}>
                  Join The Network
                </Text>
                <Text style={[s.heroSubtitle, { fontSize: heroSubtitleSize, lineHeight: heroSubtitleLineHeight }]}>
                  Connect with 500+ real estate, capital and technology professionals.
                </Text>
                <TouchableOpacity onPress={() => router.push("/auth/sign-up" as any)} activeOpacity={0.85} style={s.heroCtaWrap}>
                  <LinearGradient colors={["#ffffff", "#E9E7FF"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.heroCta}>
                    <Text style={s.heroCtaText}>Join Free</Text>
                    <View style={s.heroCtaIconWrap}>
                      <ArrowRight size={13} color="#1B196A" strokeWidth={2.3} />
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {passEvent ? (
          <TouchableOpacity
            onPress={() => router.push(`/events/${passEvent.id}` as any)}
            activeOpacity={0.9}
            style={s.conventionCard}
            accessibilityRole="button"
            accessibilityLabel={`${passEvent.title}: get your free entry pass`}
          >
            {passEvent.cover_image ? (
              <ExpoImage source={{ uri: passEvent.cover_image }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
            ) : null}
            <LinearGradient
              colors={passEvent.cover_image
                ? ["rgba(11,10,46,0.35)", "rgba(27,25,106,0.78)", "rgba(27,25,106,0.97)"]
                : ["#3B2A9A", "#1B196A", "#0B0A2E"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFillObject}
            />
            {!passEvent.cover_image ? (
              <>
                <View style={s.conventionGlowLg} />
                <View style={s.conventionGlowSm} />
              </>
            ) : null}
            <View style={s.conventionBadge}>
              <Ticket size={13} color="#1B196A" strokeWidth={2.4} />
              <Text style={s.conventionBadgeText}>FREE ENTRY PASS</Text>
            </View>
            <View style={s.conventionBody}>
              <Text style={s.conventionTitle} numberOfLines={2}>{passEvent.title}</Text>
              <View style={s.conventionMetaRow}>
                <CalendarDays size={14} color="rgba(255,255,255,0.88)" strokeWidth={2} />
                <Text style={s.conventionMeta}>{passEventDates(passEvent)}</Text>
              </View>
              {passEvent.venue || passEvent.location ? (
                <View style={s.conventionMetaRow}>
                  <MapPin size={14} color="rgba(255,255,255,0.88)" strokeWidth={2} />
                  <Text style={s.conventionMeta} numberOfLines={1}>
                    {[passEvent.venue, passEvent.location].filter(Boolean).join(", ")}
                  </Text>
                </View>
              ) : null}
              <View style={s.conventionCta}>
                <Text style={s.conventionCtaText}>Get your free pass</Text>
                <ArrowRight size={16} color="#1B196A" strokeWidth={2.4} />
              </View>
            </View>
            {passEvent.is_published === false ? (
              <View style={s.conventionDraft}><Text style={s.conventionDraftText}>DRAFT · ADMIN ONLY</Text></View>
            ) : null}
          </TouchableOpacity>
        ) : null}

        {false ? (
          <View style={s.actionGrid}>
            {ACTION_CARDS.map((card) => (
              <TouchableOpacity
                key={card.title}
                onPress={() => handleProtectedPress(card.route)}
                activeOpacity={0.85}
                style={[s.actionCard, { width: actionCardWidth, height: compactScreen ? 98 : 106 }]}
              >
                <LinearGradient
                  colors={["#312FB8", "#1B196A"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
                <View style={s.actionCircleLg} />
                <View style={s.actionCircleSm} />
                <View style={s.actionIconWrap}>
                  <card.Icon size={18} color="#FFFFFF" strokeWidth={2} />
                </View>
                <Text
                  style={[s.actionTitle, { fontSize: actionTitleFontSize, lineHeight: actionTitleLineHeight }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {card.title}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {canUseDistribution ? (
          <TouchableOpacity
            onPress={() => router.push("/distribution" as any)}
            activeOpacity={0.88}
            style={s.distributionCard}
          >
            <ExpoImage source={DISTRIBUTION_IMAGE} style={StyleSheet.absoluteFillObject} contentFit="cover" contentPosition={{ left: "50%", top: "45%" }} />
            <LinearGradient
              colors={["rgba(27,25,106,0.96)", "rgba(27,25,106,0.72)", "rgba(27,25,106,0.15)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={s.distributionIcon}>
              <Building2 size={18} color="#FFFFFF" strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.distributionTitle}>Property Distribution</Text>
              <Text style={s.distributionText}>Pakistan broker network</Text>
            </View>
            <View style={s.distributionArrow}>
              <ArrowRight size={18} color="#1B196A" strokeWidth={2.2} />
            </View>
          </TouchableOpacity>
        ) : null}

        {isAdmin ? (
          <TouchableOpacity
            onPress={() => router.push("/admin/signups" as any)}
            activeOpacity={0.88}
            style={s.distributionCard}
            accessibilityRole="button"
            accessibilityLabel="Signups: all accounts by category, with Excel export"
          >
            <LinearGradient
              colors={["#312FB8", "#1B196A"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={s.distributionIcon}>
              <UserPlus size={18} color="#FFFFFF" strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.distributionTitle}>Signups</Text>
              <Text style={s.distributionText}>All accounts by category · Excel export</Text>
            </View>
            <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>
        ) : null}

        <View style={s.insightsSection}>
          <View style={s.insightsHeader}>
            <Text style={s.insightsHeading}>Hot News From The Market</Text>
            {isAdmin ? (
              <TouchableOpacity
                onPress={() => router.push("/articles/write" as any)}
                activeOpacity={0.85}
                style={s.insightsAdminBtn}
              >
                <PenLine size={14} color="#312FB8" strokeWidth={2.1} />
                <Text style={s.insightsAdminBtnTxt}>Add</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={s.insightsList}>
            {insights.length ? (
              insights.map((insight) => (
                <TouchableOpacity
                  key={insight.id}
                  style={s.insightCard}
                  activeOpacity={0.9}
                  onPress={() =>
                    router.push({
                      pathname: "/articles/[id]",
                      params: {
                        id: insight.id,
                        title: insight.text,
                        excerpt: insight.excerpt ?? insight.label,
                        body: insight.body,
                        cover_url: insight.image,
                        author: insight.source,
                        published_at: insight.publishedAt ?? "2026-04-06T00:00:00.000Z",
                      },
                    } as any)
                  }
                >
                  <View style={s.insightRow}>
                    <View style={s.insightCopy}>
                      <Text style={s.insLabel} numberOfLines={1}>{insight.label}</Text>
                      <Text style={s.insText} numberOfLines={2} ellipsizeMode="tail">{insight.text}</Text>
                      <Text style={s.insSource} numberOfLines={1}>{insight.source}</Text>
                    </View>
                    <ExpoImage source={{ uri: insight.image }} style={s.insightImage} contentFit="cover" />
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <View style={s.insightsEmpty}>
                <Text style={s.insightsEmptyTitle}>No articles published yet</Text>
                <Text style={s.insightsEmptyText}>
                  {isAdmin ? "Use Add to publish the first article." : "Check back soon for market updates."}
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <AuthRequiredModal visible={showAuthPrompt} onClose={() => setShowAuthPrompt(false)} />
    </AppShell>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  screenContent: { paddingBottom: 40 },
  heroBanner: { marginHorizontal: 16, marginTop: 16, borderRadius: 24, overflow: "hidden" },
  heroContent: { flex: 1, justifyContent: "flex-end", padding: 20 },
  heroContentCompact: { justifyContent: "center", paddingVertical: 14, paddingHorizontal: 16 },
  greetingName: { color: "#fff", fontSize: 20, lineHeight: 24, fontFamily: "Outfit_700Bold", letterSpacing: 0 },
  greetingSubtitle: { color: "#C8C5FF", fontSize: 12.5, lineHeight: 16, fontFamily: "Outfit_300Light", letterSpacing: 0, marginTop: 3, maxWidth: 320 },
  conventionCard: { marginHorizontal: 16, marginTop: 14, borderRadius: 22, overflow: "hidden", minHeight: 236, backgroundColor: "#1B196A" },
  conventionGlowLg: { position: "absolute", right: -40, top: -50, width: 190, height: 190, borderRadius: 95, backgroundColor: "rgba(160,130,255,0.22)" },
  conventionGlowSm: { position: "absolute", right: 60, top: 70, width: 70, height: 70, borderRadius: 35, backgroundColor: "rgba(245,165,36,0.16)" },
  conventionBadge: {
    position: "absolute", top: 16, left: 16, flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#F5A524", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  conventionBadgeText: { color: "#1B196A", fontSize: 11, fontFamily: "Outfit_700Bold", letterSpacing: 0.5 },
  conventionBody: { flex: 1, justifyContent: "flex-end", padding: 18, paddingTop: 60 },
  conventionTitle: { color: "#fff", fontSize: 24, lineHeight: 29, fontFamily: "Outfit_700Bold", letterSpacing: 0, marginBottom: 8 },
  conventionMetaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  conventionMeta: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontFamily: "Outfit_500Medium", flexShrink: 1 },
  conventionCta: {
    marginTop: 14, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11,
  },
  conventionCtaText: { color: "#1B196A", fontSize: 14, fontFamily: "Outfit_700Bold" },
  conventionDraft: { position: "absolute", top: 16, right: 16, backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  conventionDraftText: { color: "#fff", fontSize: 10, fontFamily: "Outfit_700Bold", letterSpacing: 0.5 },
  heroEyebrow: { color: "rgba(255,255,255,0.72)", fontSize: 11, fontFamily: "Outfit_600SemiBold", letterSpacing: 0, marginBottom: 3 },
  heroTitle: { color: "#fff", fontSize: 25, fontFamily: "Outfit_700Bold", lineHeight: 32, letterSpacing: 0, paddingBottom: 20 },
  heroSubtitle: { color: "#C8C5FF", fontSize: 14, fontFamily: "Outfit_300Light", letterSpacing: 0, marginTop: 2, maxWidth: 290, lineHeight: 17 },
  heroCtaWrap: { marginTop: 16, alignSelf: "flex-start", borderRadius: 12, overflow: "hidden" },
  heroCta: { paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  heroCtaText: { color: "#1B196A", fontSize: 13, fontFamily: "Outfit_600SemiBold", letterSpacing: 0 },
  heroCtaIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(27,25,106,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 16,
  },
  actionCard: {
    borderRadius: 20,
    padding: 16,
    overflow: "hidden",
    justifyContent: "flex-start",
    paddingTop: 58,
  },
  actionIconWrap: {
    position: "absolute",
    top: 16,
    left: 16,
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  actionCircleLg: {
    position: "absolute",
    right: -18,
    top: -18,
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  actionCircleSm: {
    position: "absolute",
    right: 10,
    top: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  actionTitle: {
    color: "#fff",
    fontFamily: "Outfit_600SemiBold",
    letterSpacing: 0,
    marginLeft: 3,
    paddingRight: 8,
    flexShrink: 1,
  },
  distributionCard: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 18,
    overflow: "hidden",
    padding: 16,
    minHeight: 104,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  distributionIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  distributionArrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  distributionTitle: { color: "#fff", fontSize: 18, fontFamily: "Outfit_600SemiBold", letterSpacing: 0 },
  distributionText: { color: "rgba(255,255,255,0.85)", fontSize: 13, fontFamily: "Outfit_400Regular", letterSpacing: 0, marginTop: 2 },
  insightsSection: { marginTop: 28 },
  insightsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  insightsHeading: {
    fontSize: 23,
    fontFamily: "Outfit_700Bold",
    color: "#121426",
    letterSpacing: -0.5,
    marginLeft: 2,
    flex: 1,
  },
  insightsAdminBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#EEEDFE",
    borderWidth: 1,
    borderColor: "rgba(49,47,184,0.14)",
  },
  insightsAdminBtnTxt: {
    fontSize: 12,
    fontFamily: "Outfit_600SemiBold",
    letterSpacing: 0,
    color: "#312FB8",
  },
  insightsList: {
    paddingHorizontal: 16,
    gap: 10,
  },
  insightCard: {
    backgroundColor: "#fff",
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: "rgba(49,47,184,0.08)",
    padding: 16,
    minHeight: 122,
    shadowColor: "#16163D",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 4,
  },
  insightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  insightCopy: {
    flex: 1,
    minHeight: 90,
    justifyContent: "space-between",
  },
  insLabel: {
    fontSize: 10,
    fontFamily: "Outfit_600SemiBold",
    color: "#312FB8",
    letterSpacing: 0,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  insText: {
    fontSize: 13,
    color: "#1a1a2e",
    fontFamily: "Outfit_400Regular",
    lineHeight: 18,
    letterSpacing: 0,
    flexShrink: 1,
  },
  insSource: {
    fontSize: 10,
    color: "#0F6E56",
    fontFamily: "Outfit_600SemiBold",
    letterSpacing: 0,
    marginTop: 10,
  },
  insightImage: {
    width: 82,
    height: 82,
    borderRadius: 14,
    backgroundColor: "#e9ecf7",
  },
  insightsEmpty: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 0.5,
    borderColor: "rgba(49,47,184,0.08)",
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 122,
  },
  insightsEmptyTitle: {
    fontSize: 15,
    fontFamily: "Outfit_600SemiBold",
    letterSpacing: 0,
    color: "#121426",
    marginBottom: 6,
  },
  insightsEmptyText: {
    fontSize: 13,
    fontFamily: "Outfit_400Regular",
    letterSpacing: 0,
    color: "#7B8196",
    textAlign: "center",
  },
});
