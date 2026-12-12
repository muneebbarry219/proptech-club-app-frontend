import type { ComponentType, ReactNode } from "react";
import {
  Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
  type KeyboardTypeOptions, type StyleProp, type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, FileText, UploadCloud } from "lucide-react-native";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";

/** Content never stretches wider than this (web, tablets); phones use the full width. */
const MAX_CONTENT_WIDTH = 760;

export const C = {
  primary: "#312FB8",
  primaryDark: "#1B196A",
  primarySoft: "#EEEDFE",
  bg: "#f4f1ff",
  card: "#ffffff",
  text: "#121426",
  muted: "#6B7088",
  faint: "#A3A7BA",
  border: "rgba(49,47,184,0.10)",
  danger: "#DC2626",
};

// ── Status colours ────────────────────────────────────────────

const TONES = {
  green: { fg: "#15803D", bg: "#DCFCE7" },
  amber: { fg: "#B45309", bg: "#FEF3C7" },
  blue: { fg: "#1D4ED8", bg: "#DBEAFE" },
  slate: { fg: "#475569", bg: "#E2E8F0" },
  red: { fg: "#B91C1C", bg: "#FEE2E2" },
  indigo: { fg: C.primary, bg: C.primarySoft },
  teal: { fg: "#0F766E", bg: "#CCFBF1" },
} as const;
type Tone = keyof typeof TONES;

const STATUS_TONE: Record<string, Tone> = {
  available: "green", blocked: "amber", reserved: "blue", sold: "slate",
  pending: "amber", approved: "green", rejected: "red", suspended: "slate",
  new: "indigo", contacted: "blue", qualified: "teal", won: "green", lost: "red",
  requested: "amber", expired: "slate", cancelled: "slate",
  earned: "blue", paid: "green", void: "slate",
  booked: "blue", draft: "slate", active: "green", archived: "slate",
};

export const UNIT_STATUS_COLOR: Record<string, string> = {
  available: "#22C55E", blocked: "#F59E0B", reserved: "#3B82F6", sold: "#94A3B8",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = TONES[STATUS_TONE[status] ?? "slate"];
  return (
    <View style={[s.badge, { backgroundColor: tone.bg }]}>
      <Text style={[s.badgeText, { color: tone.fg }]}>{(label ?? status).replace(/_/g, " ")}</Text>
    </View>
  );
}

// ── Alerts that also work on web ──────────────────────────────

export function notify(title: string, message?: string) {
  if (Platform.OS === "web") {
    (globalThis as any).alert?.(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
}

export function confirmAction(title: string, message: string, confirmLabel: string, onConfirm: () => void) {
  if (Platform.OS === "web") {
    if ((globalThis as any).confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: confirmLabel, onPress: onConfirm },
  ]);
}

/** Shows the error of a failed action. Returns true when the action succeeded. */
export function handled(result: { ok: true } | { ok: false; error: string }, successTitle?: string, successMessage?: string) {
  if (!result.ok) {
    notify("Not possible", result.error);
    return false;
  }
  if (successTitle) notify(successTitle, successMessage);
  return true;
}

// ── Layout ────────────────────────────────────────────────────

export function DScreen({
  title, subtitle, eyebrow, right, children, scroll = true, onBack, backTo,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  onBack?: () => void;
  /** Fallback route when there is no history (e.g. opened by deep link or web refresh). */
  backTo?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const goBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
    else router.replace((backTo ?? "/distribution") as any);
  };
  return (
    <View style={s.screen}>
      <StatusBar style="light" />
      <LinearGradient colors={[C.primaryDark, C.primary, "#5B3FD0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.header, { paddingTop: insets.top + 14 }]}>
        <View style={s.headerInner}>
          <TouchableOpacity onPress={goBack} style={s.backBtn} activeOpacity={0.8} accessibilityLabel="Back">
            <ArrowLeft size={18} color="#fff" strokeWidth={2.3} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            {eyebrow ? <Text style={s.eyebrow} numberOfLines={1}>{eyebrow}</Text> : null}
            <Text style={s.title} numberOfLines={2}>{title}</Text>
            {subtitle ? <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
          {right ? <View style={{ justifyContent: "center" }}>{right}</View> : null}
        </View>
      </LinearGradient>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[s.body, s.bodyWidth, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[s.body, s.bodyWidth, { flex: 1 }]}>{children}</View>
      )}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={[s.card, style]}>
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={s.statGrid}>{children}</View>;
}

export function Stat({ label, value, hint, tone, icon: Icon }: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: Tone;
  icon?: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
}) {
  const color = tone ? TONES[tone].fg : C.text;
  const iconTone = TONES[tone ?? "indigo"];
  return (
    <View style={s.stat}>
      <View style={s.statHead}>
        {Icon ? <View style={[s.statIcon, { backgroundColor: iconTone.bg }]}><Icon size={15} color={iconTone.fg} strokeWidth={2.2} /></View> : null}
        <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
      </View>
      <Text style={[s.statValue, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      {hint ? <Text style={s.statHint} numberOfLines={1}>{hint}</Text> : null}
    </View>
  );
}

export function Chips<T extends string>({
  options, value, onChange,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <TouchableOpacity key={o.value} onPress={() => onChange(o.value)} style={[s.chip, active && s.chipActive]} activeOpacity={0.8}>
            <Text style={[s.chipText, active && s.chipTextActive]}>
              {o.label}{o.count !== undefined ? ` · ${o.count}` : ""}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function Button({
  label, onPress, variant = "primary", icon: Icon, disabled, small, style, accessibilityLabel,
}: {
  label: string;
  /** Needed when label is empty (icon-only button). */
  accessibilityLabel?: string;
  onPress: () => void;
  /** onDark: for the coloured screen header. */
  variant?: "primary" | "secondary" | "danger" | "ghost" | "success" | "onDark";
  icon?: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    primary: { bg: C.primary, fg: "#fff", border: C.primary },
    success: { bg: "#15803D", fg: "#fff", border: "#15803D" },
    secondary: { bg: C.primarySoft, fg: C.primary, border: "rgba(49,47,184,0.16)" },
    danger: { bg: "#FEE2E2", fg: "#B91C1C", border: "#FECACA" },
    ghost: { bg: "transparent", fg: C.primary, border: "transparent" },
    onDark: { bg: "rgba(255,255,255,0.14)", fg: "#fff", border: "rgba(255,255,255,0.2)" },
  }[variant];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      activeOpacity={0.85}
      style={[
        s.button,
        small && s.buttonSmall,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {Icon ? <Icon size={small ? 14 : 16} color={palette.fg} strokeWidth={2.2} /> : null}
      {label ? <Text style={[s.buttonText, small && s.buttonTextSmall, { color: palette.fg }]}>{label}</Text> : null}
    </TouchableOpacity>
  );
}

export function Field({
  label, value, onChangeText, placeholder, keyboardType, multiline, hint, autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  hint?: string;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
}) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.faint}
        keyboardType={keyboardType}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        style={[s.input, multiline && s.inputMulti]}
      />
      {hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function KV({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={s.kv}>
      <Text style={s.kvLabel}>{label}</Text>
      {typeof value === "string" || typeof value === "number" ? <Text style={s.kvValue}>{value}</Text> : value}
    </View>
  );
}

/** A titled block of label / value rows, e.g. "Company" or "Contact person". */
export function InfoGroup({ title, children }: { title: string; children: ReactNode }) {
  const rows = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View style={s.group}>
      <Text style={s.groupTitle}>{title}</Text>
      <View style={s.groupBody}>
        {rows.map((row, i) => (
          <View key={i} style={i > 0 ? s.infoRowDivider : undefined}>{row}</View>
        ))}
      </View>
    </View>
  );
}

export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      {typeof value === "string" || typeof value === "number"
        ? <Text style={s.infoValue} selectable>{value === "" ? "—" : value}</Text>
        : value}
    </View>
  );
}

/** Wraps document tiles: side by side on wide screens, stacked on phones. */
export function DocumentGrid({ children }: { children: ReactNode }) {
  return <View style={s.docGrid}>{children}</View>;
}

/** One verification document: uploaded (solid, green) or still missing (dashed). */
export function DocumentTile({
  title, subtitle, ready, actionLabel, onAction, disabled,
}: {
  title: string;
  subtitle: string;
  ready: boolean;
  actionLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
}) {
  const Icon = ready ? FileText : UploadCloud;
  return (
    <View style={[s.docTile, ready ? s.docTileReady : s.docTileEmpty]}>
      <View style={[s.docIcon, { backgroundColor: ready ? "#DCFCE7" : C.primarySoft }]}>
        <Icon size={20} color={ready ? "#15803D" : C.primary} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.docTitle} numberOfLines={1}>{title}</Text>
        <Text style={s.docSub} numberOfLines={1}>{subtitle}</Text>
      </View>
      {actionLabel && onAction ? (
        <Button small variant={ready ? "secondary" : "primary"} label={actionLabel} onPress={onAction} disabled={disabled} />
      ) : null}
    </View>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
    </View>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function Strong({ children, style }: { children: ReactNode; style?: any }) {
  return <Text style={[s.strong, style]}>{children}</Text>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.row, style]}>{children}</View>;
}

/** Horizontal stacked bar of unit statuses. */
export function InventoryBar({ byStatus, total }: { byStatus: Record<string, number>; total: number }) {
  if (!total) return <View style={[s.bar, { backgroundColor: "#E5E7EB" }]} />;
  return (
    <View>
      <View style={s.bar}>
        {(["sold", "reserved", "blocked", "available"] as const).map((k) =>
          byStatus[k] ? <View key={k} style={{ flex: byStatus[k], backgroundColor: UNIT_STATUS_COLOR[k] }} /> : null,
        )}
      </View>
      <View style={s.legend}>
        {(["available", "blocked", "reserved", "sold"] as const).map((k) => (
          <View key={k} style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: UNIT_STATUS_COLOR[k] }]} />
            <Text style={s.legendText}>{k} {byStatus[k] ?? 0}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Schematic floor plan generated from the unit's size and bedroom count.
 * Stands in until the developer uploads real plan drawings (collateral).
 */
export function FloorPlan({ bedrooms, areaSqm, accent = C.primary }: { bedrooms: number; areaSqm: number; accent?: string }) {
  const W = 320;
  const H = 200;
  const pad = 8;
  const rooms: Array<{ x: number; y: number; w: number; h: number; label: string }> = [];
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  const beds = Math.min(Math.max(bedrooms, 0), 5);
  const living = { x: pad, y: pad, w: innerW * (beds ? 0.55 : 0.68), h: innerH * 0.62, label: beds ? "Living / Dining" : "Studio living" };
  rooms.push(living);
  rooms.push({ x: pad, y: pad + living.h, w: living.w * 0.55, h: innerH - living.h, label: "Kitchen" });
  rooms.push({ x: pad + living.w * 0.55, y: pad + living.h, w: living.w * 0.45, h: innerH - living.h, label: "Bath" });
  const sideX = pad + living.w;
  const sideW = innerW - living.w;
  const sideRooms = Math.max(beds, 1);
  for (let i = 0; i < sideRooms; i += 1) {
    const h = innerH / sideRooms;
    rooms.push({ x: sideX, y: pad + i * h, w: sideW, h, label: beds ? (i === 0 ? "Master bed" : `Bed ${i + 1}`) : "Balcony" });
  }
  return (
    <View style={s.planWrap}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Rect x={pad} y={pad} width={innerW} height={innerH} fill="#FAFAFF" stroke={accent} strokeWidth={3} />
        {rooms.map((r, i) => (
          <Rect key={`r${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={accent} strokeWidth={1.5} />
        ))}
        {rooms.map((r, i) => (
          <SvgText key={`t${i}`} x={r.x + r.w / 2} y={r.y + r.h / 2 + 4} fontSize={10} fill={C.muted} textAnchor="middle">
            {r.label}
          </SvgText>
        ))}
        <Line x1={pad + 20} y1={pad} x2={pad + 52} y2={pad} stroke="#FAFAFF" strokeWidth={4} />
      </Svg>
      <Text style={s.planCaption}>Indicative layout · {areaSqm} m² ({Math.round(areaSqm * 10.764)} sq ft)</Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: {
    paddingHorizontal: 16, paddingBottom: 18, borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  headerInner: {
    flexDirection: "row", alignItems: "center", gap: 12, width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center",
  },
  bodyWidth: { width: "100%", maxWidth: MAX_CONTENT_WIDTH, alignSelf: "center" },
  group: { gap: 6 },
  groupTitle: { fontSize: 11, fontWeight: "700", color: C.muted, letterSpacing: 0.6, textTransform: "uppercase" },
  groupBody: { backgroundColor: "#F8F8FC", borderRadius: 14, paddingHorizontal: 12, borderWidth: 0.5, borderColor: C.border },
  infoRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 2, paddingVertical: 10 },
  infoRowDivider: { borderTopWidth: 0.5, borderTopColor: "rgba(49,47,184,0.10)" },
  infoLabel: { fontSize: 12, color: C.muted, minWidth: 96 },
  infoValue: { fontSize: 13, color: C.text, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  docGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  docTile: {
    flexGrow: 1, flexBasis: 240, flexDirection: "row", alignItems: "center", gap: 12, padding: 12,
    borderRadius: 14, borderWidth: 1, backgroundColor: "#fff",
  },
  docTileReady: { borderColor: "rgba(21,128,61,0.25)", borderStyle: "solid" },
  docTileEmpty: { borderColor: "rgba(49,47,184,0.25)", borderStyle: "dashed", backgroundColor: "#FAFAFF" },
  docIcon: { width: 40, height: 40, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  docTitle: { fontSize: 13, fontWeight: "600", color: C.text },
  docSub: { fontSize: 11, color: C.muted, marginTop: 2 },
  backBtn: {
    width: 36, height: 36, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.2)",
  },
  eyebrow: { fontSize: 12, color: "#D5D3FF", fontWeight: "500" },
  title: { fontSize: 21, color: "#fff", fontWeight: "700" },
  subtitle: { fontSize: 12, color: "#D5D3FF", marginTop: 1 },
  body: { padding: 16, gap: 14 },
  card: {
    backgroundColor: C.card, borderRadius: 18, padding: 14, borderWidth: 0.5, borderColor: C.border,
    shadowColor: "#16163D", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.05, shadowRadius: 12, elevation: 2,
  },
  section: { gap: 10 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: C.text, flex: 1 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: {
    flexGrow: 1, flexBasis: "45%", backgroundColor: "#fff", borderRadius: 16, padding: 12,
    borderWidth: 0.5, borderColor: C.border,
    shadowColor: "#16163D", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.05, shadowRadius: 12, elevation: 2,
  },
  statHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  statIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  statLabel: { fontSize: 12, color: C.muted, fontWeight: "500", flexShrink: 1 },
  statValue: { fontSize: 23, fontWeight: "700", marginTop: 8 },
  statHint: { fontSize: 11, color: C.muted, marginTop: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontSize: 10, fontWeight: "600", textTransform: "capitalize" },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "#fff",
    borderWidth: 1, borderColor: C.border,
  },
  chipActive: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontSize: 12, color: C.muted, fontWeight: "500" },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  button: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
    paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12, borderWidth: 1,
  },
  buttonSmall: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9 },
  buttonText: { fontSize: 14, fontWeight: "600" },
  buttonTextSmall: { fontSize: 12 },
  field: { gap: 5 },
  fieldLabel: { fontSize: 12, color: C.muted, fontWeight: "600" },
  input: {
    backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "rgba(49,47,184,0.16)",
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: C.text,
  },
  inputMulti: { minHeight: 90, textAlignVertical: "top" },
  fieldHint: { fontSize: 11, color: C.faint },
  kv: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 5 },
  kvLabel: { fontSize: 12, color: C.muted },
  kvValue: { fontSize: 13, color: C.text, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  empty: { alignItems: "center", padding: 20, backgroundColor: "#fff", borderRadius: 16, borderWidth: 0.5, borderColor: C.border },
  emptyTitle: { fontSize: 14, fontWeight: "600", color: C.text },
  emptyText: { fontSize: 12, color: C.muted, marginTop: 4, textAlign: "center" },
  muted: { fontSize: 12, color: C.muted },
  strong: { fontSize: 14, color: C.text, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: "#E5E7EB" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, color: C.muted, textTransform: "capitalize" },
  planWrap: { backgroundColor: "#fff", borderRadius: 14, padding: 8 },
  planCaption: { fontSize: 11, color: C.muted, textAlign: "center", marginTop: 4 },
});
