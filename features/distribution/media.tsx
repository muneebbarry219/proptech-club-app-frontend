import { useRef, useState, type ReactNode } from "react";
import {
  FlatList, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions,
  type StyleProp, type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Building2, Check, ChevronLeft, ChevronRight, CloudUpload, ImagePlus, Pencil, Star, Trash2, X } from "lucide-react-native";
import { pickImages } from "./imageFiles";
import { pickPhotos, readBuiltInPhoto } from "./photoFile";
import type { NewMedia } from "./remote";
import { useDistribution } from "./store";
import type { MediaKind, Project, ProjectMedia } from "./types";
import { Button, C, Muted, Strong, confirmAction, handled } from "./ui";

export const MEDIA_KIND_LABEL: Record<MediaKind, string> = {
  photo: "Photos",
  floor_plan: "Floor plans",
  map: "Location map",
};

/** Image source for expo-image: the built-in file, or the uploaded file's link. */
export const srcOf = (item: ProjectMedia) => item.asset ?? { uri: item.url };

/** Which part of a cropped image stays visible. */
export const focusOf = (item: ProjectMedia) => ({ left: "50%", top: `${item.focusY ?? 50}%` }) as const;

export function coverOf(project: Project): ProjectMedia | undefined {
  return project.media.find((m) => m.kind === "photo");
}

export function mediaOfKind(project: Project, kind: MediaKind) {
  return project.media.filter((m) => m.kind === kind);
}

/** The floor plan that matches a unit by tower ("Tower A") or type ("Type A …"), if one was uploaded. */
export function floorPlanFor(project: Project, unit: { tower: string; unitType: string }): ProjectMedia | undefined {
  const plans = mediaOfKind(project, "floor_plan");
  const norm = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();
  const keys = [unit.unitType.split("·")[0], unit.tower].map(norm).filter(Boolean);
  return plans.find((p) => keys.some((k) => norm(p.caption) === k))
    ?? plans.find((p) => p.caption && keys.some((k) => k.startsWith(norm(p.caption)) || norm(p.caption).startsWith(k)));
}

/** Darkens a #RRGGBB colour; used for the cover fallback gradient. */
function shade(hex: string, amount: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return C.primaryDark;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - amount))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The project's cover photo with a dark fade at the bottom for text, or, until a
 * photo is uploaded, a branded gradient with a skyline in the project's colour.
 */
export function ProjectCover({
  project, height = 180, radius = 18, children, style, fade = true,
}: {
  project: Project;
  height?: number;
  radius?: number;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  fade?: boolean;
}) {
  const cover = coverOf(project);
  const accent = project.accentColor || C.primary;
  return (
    <View style={[{ height, borderRadius: radius, overflow: "hidden", backgroundColor: shade(accent, 0.35) }, style]}>
      {cover ? (
        <Image source={srcOf(cover)} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={focusOf(cover)} transition={250} cachePolicy="memory-disk" />
      ) : (
        <LinearGradient colors={[accent, shade(accent, 0.45)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}>
          <View style={m.skyline} pointerEvents="none">
            {[0.42, 0.7, 0.55, 0.88, 0.5, 0.64, 0.36].map((h, i) => (
              <View key={i} style={[m.tower, { height: `${h * 100}%`, opacity: 0.1 + (i % 3) * 0.05 }]} />
            ))}
          </View>
          <View style={m.placeholderIcon} pointerEvents="none">
            <Building2 size={28} color="rgba(255,255,255,0.55)" strokeWidth={1.6} />
          </View>
        </LinearGradient>
      )}
      {fade ? (
        <LinearGradient
          colors={["rgba(8,10,28,0)", "rgba(8,10,28,0.15)", "rgba(8,10,28,0.78)"]}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      {children ? <View style={m.coverContent}>{children}</View> : null}
    </View>
  );
}

/** A frosted pill for facts shown on top of a cover photo. */
export function CoverPill({ children, tone = "dark" }: { children: ReactNode; tone?: "dark" | "light" }) {
  return (
    <View style={[m.pill, tone === "light" && m.pillLight]}>
      <Text style={[m.pillText, tone === "light" && m.pillTextLight]} numberOfLines={1}>{children}</Text>
    </View>
  );
}

/** A horizontal row of thumbnails; tapping one opens the full-screen viewer. */
export function MediaStrip({ items, size = 132, contain = false }: { items: ProjectMedia[]; size?: number; contain?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return null;
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
        {items.map((item, i) => (
          <TouchableOpacity key={item.id} onPress={() => setOpen(i)} activeOpacity={0.85} accessibilityLabel={item.caption || `Image ${i + 1}`}>
            <View style={[m.thumb, { width: size * 1.33, height: size }, contain && m.thumbContain]}>
              <Image source={srcOf(item)} style={StyleSheet.absoluteFill} contentFit={contain ? "contain" : "cover"} transition={200} cachePolicy="memory-disk" />
              {item.caption ? (
                <LinearGradient colors={["rgba(8,10,28,0)", "rgba(8,10,28,0.75)"]} style={m.thumbCaptionWrap}>
                  <Text style={m.thumbCaption} numberOfLines={1}>{item.caption}</Text>
                </LinearGradient>
              ) : null}
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <MediaViewer items={items} index={open} onClose={() => setOpen(null)} />
    </>
  );
}

/** One large image (e.g. a unit's floor plan) that opens full screen when tapped. */
export function MediaPreview({ item, height = 240 }: { item: ProjectMedia; height?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} activeOpacity={0.9} accessibilityLabel={`Open ${item.caption || "image"}`}>
        <View style={[m.preview, { height }]}>
          <Image source={srcOf(item)} style={StyleSheet.absoluteFill} contentFit="contain" transition={200} cachePolicy="memory-disk" />
        </View>
      </TouchableOpacity>
      <MediaViewer items={[item]} index={open ? 0 : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** Full-screen image viewer: swipe, or use the arrows. Closed while `index` is null. */
export function MediaViewer({ items, index, onClose }: { items: ProjectMedia[]; index: number | null; onClose: () => void }) {
  if (index === null || !items.length) return null;
  return <OpenViewer items={items} start={Math.min(index, items.length - 1)} onClose={onClose} />;
}

function OpenViewer({ items, start, onClose }: { items: ProjectMedia[]; start: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<ProjectMedia>>(null);
  const [page, setPage] = useState(start);
  const index = Math.min(page, items.length - 1);
  const go = (next: number) => list.current?.scrollToIndex({ index: next, animated: true });
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={m.viewer}>
        <FlatList
          // Remount on rotation / window resize so the open picture stays aligned.
          key={width}
          ref={list}
          data={items}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(item) => item.id}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const next = Math.round(e.nativeEvent.contentOffset.x / width);
            if (next >= 0 && next < items.length) setPage(next);
          }}
          renderItem={({ item }) => (
            <Image source={srcOf(item)} style={{ width, height }} contentFit="contain" cachePolicy="memory-disk" accessibilityLabel={item.caption} />
          )}
        />
        <TouchableOpacity onPress={onClose} style={[m.round, { top: insets.top + 14, right: 14 }]} accessibilityRole="button" accessibilityLabel="Close">
          <X size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        {index > 0 ? (
          <TouchableOpacity onPress={() => go(index - 1)} style={[m.round, { left: 14, top: height / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Previous picture">
            <ChevronLeft size={22} color="#fff" />
          </TouchableOpacity>
        ) : null}
        {index < items.length - 1 ? (
          <TouchableOpacity onPress={() => go(index + 1)} style={[m.round, { right: 14, top: height / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Next picture">
            <ChevronRight size={22} color="#fff" />
          </TouchableOpacity>
        ) : null}
        <View style={[m.viewerBottom, { paddingBottom: insets.bottom + 18 }]} pointerEvents="none">
          <Text style={m.viewerCaption}>{[items[index].caption, `${index + 1} / ${items.length}`].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
    </Modal>
  );
}

/** Upload, caption, reorder and delete a project's images (developer team and admins). */
export function MediaManager({ project }: { project: Project }) {
  const { state, act, busy } = useDistribution();
  const [uploading, setUploading] = useState<MediaKind | "all" | null>(null);
  const [editing, setEditing] = useState<{ id: string; caption: string } | null>(null);

  const add = async (kind: MediaKind | "all", prepare: () => Promise<NewMedia[]>, done: (count: number) => string, message?: string) => {
    setUploading(kind);
    try {
      const items = await prepare();
      if (items.length) await act((api) => api.addProjectMedia(project.id, items), done(items.length), message);
    } catch (e) {
      handled({ ok: false, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setUploading(null);
    }
  };
  const working = busy || uploading !== null;

  if (!state.mediaReady) {
    return <Muted>Picture upload is not available right now. Refresh the page. If this stays, the project media SQL still has to be run in Supabase.</Muted>;
  }

  // Uploading one new picture would replace every built-in image, so those are copied online first.
  const builtIn = project.media.filter((item) => item.bundled);
  if (builtIn.length) {
    return (
      <View style={{ gap: 10 }}>
        <Strong>Move pictures online</Strong>
        <Muted>
          These {builtIn.length} images are stored inside the app. Move them to online storage once, then you can add,
          rename and delete images here without a new app version.
        </Muted>
        <Button
          icon={CloudUpload}
          disabled={working}
          label={working ? "Uploading…" : `Move ${builtIn.length} images online`}
          onPress={() => void add(
            "all",
            () => Promise.all(builtIn.map(async (item) => ({
              kind: item.kind, caption: item.caption, file: await readBuiltInPhoto(item.asset!, `${item.caption}.jpg`),
            }))),
            (count) => `${count} images are now online`,
          )}
        />
      </View>
    );
  }

  const saveCaption = async () => {
    if (!editing) return;
    if (await act((api) => api.updateProjectMedia(editing.id, { caption: editing.caption }))) setEditing(null);
  };

  return (
    <View style={{ gap: 14 }}>
      {(["photo", "floor_plan", "map"] as MediaKind[]).map((kind) => {
        const items = mediaOfKind(project, kind);
        return (
          <View key={kind} style={m.group}>
            <View style={m.groupHead}>
              <Text style={m.groupTitle}>{MEDIA_KIND_LABEL[kind]} · {items.length}</Text>
              <Button
                small
                variant="secondary"
                icon={ImagePlus}
                label={uploading === kind ? "Uploading…" : "Add"}
                disabled={working}
                accessibilityLabel={`Add ${MEDIA_KIND_LABEL[kind].toLowerCase()}`}
                onPress={() => void add(
                  kind,
                  // Photos come from the phone's photo library; plans and maps are usually files.
                  async () => (await (kind === "photo" ? pickPhotos() : pickImages())).map((file) => ({ kind, file })),
                  (count) => (count === 1 ? "Image added" : `${count} images added`),
                  kind === "photo" ? "The first photo is the cover brokers see. Use the star to change it." : undefined,
                )}
              />
            </View>
            {items.length === 0 ? (
              <Muted>
                {kind === "photo"
                  ? "Add exterior, interior and amenity photos. The first one becomes the cover."
                  : kind === "floor_plan"
                    ? "Name each plan after the tower or unit type it shows (e.g. “Tower A”, “Type B”) and it appears on those units."
                    : "A location or route map for buyers."}
              </Muted>
            ) : (
              <View style={m.grid}>
                {items.map((item, i) => {
                  const isEditing = editing?.id === item.id;
                  return (
                    <View key={item.id} style={m.tile}>
                      <View style={[m.tileImage, kind !== "photo" && m.thumbContain]}>
                        <Image source={srcOf(item)} style={StyleSheet.absoluteFill} contentFit={kind === "photo" ? "cover" : "contain"} cachePolicy="memory-disk" />
                        {kind === "photo" && i === 0 ? <View style={m.coverBadge}><Text style={m.coverBadgeText}>Cover</Text></View> : null}
                      </View>
                      {isEditing ? (
                        <View style={m.captionEdit}>
                          <TextInput
                            value={editing.caption}
                            onChangeText={(caption) => setEditing({ id: item.id, caption })}
                            placeholder="Caption"
                            placeholderTextColor={C.faint}
                            style={m.captionInput}
                            autoFocus
                            onSubmitEditing={() => void saveCaption()}
                          />
                          <TouchableOpacity onPress={() => void saveCaption()} style={m.iconBtn} accessibilityLabel="Save caption">
                            <Check size={15} color="#15803D" strokeWidth={2.4} />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={[m.tileCaption, !item.caption && { color: C.faint }]} numberOfLines={1}>{item.caption || "No caption"}</Text>
                      )}
                      <View style={m.tileActions}>
                        {i > 0 ? (
                          <TouchableOpacity
                            style={m.iconBtn}
                            disabled={busy}
                            accessibilityLabel={kind === "photo" ? "Make cover" : "Move to first"}
                            onPress={() => void act((api) => api.moveProjectMediaFirst(project.id, item.id))}
                          >
                            <Star size={15} color="#B45309" strokeWidth={2.2} />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity style={m.iconBtn} disabled={busy} accessibilityLabel="Edit caption" onPress={() => setEditing({ id: item.id, caption: item.caption })}>
                          <Pencil size={15} color={C.primary} strokeWidth={2.2} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={m.iconBtn}
                          disabled={busy}
                          accessibilityLabel="Delete image"
                          onPress={() => confirmAction("Delete this image?", item.caption || "It is removed for everyone.", "Delete",
                            () => void act((api) => api.removeProjectMedia(item.id), "Image deleted"))}
                        >
                          <Trash2 size={15} color="#B91C1C" strokeWidth={2.2} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const m = StyleSheet.create({
  skyline: { position: "absolute", left: 0, right: 0, bottom: 0, height: "62%", flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 18 },
  tower: { flex: 1, backgroundColor: "#fff", borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  placeholderIcon: { position: "absolute", top: 16, right: 16 },
  coverContent: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, gap: 6 },
  pill: {
    alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)", borderWidth: 0.5, borderColor: "rgba(255,255,255,0.35)",
  },
  pillLight: { backgroundColor: "#fff", borderColor: "#fff" },
  pillText: { color: "#fff", fontSize: 11, fontWeight: "700", letterSpacing: 0.2 },
  pillTextLight: { color: C.text },
  thumb: { borderRadius: 14, overflow: "hidden", backgroundColor: "#E7E6F5" },
  thumbContain: { backgroundColor: "#fff", borderWidth: 0.5, borderColor: C.border },
  thumbCaptionWrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 9, paddingTop: 16, paddingBottom: 7 },
  thumbCaption: { color: "#fff", fontSize: 11, fontWeight: "600" },
  preview: { borderRadius: 16, overflow: "hidden", backgroundColor: "#fff", borderWidth: 0.5, borderColor: C.border },
  viewer: { flex: 1, backgroundColor: "#06070F" },
  round: { position: "absolute", width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)" },
  viewerBottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 14, backgroundColor: "rgba(6,7,15,0.6)" },
  viewerCaption: { color: "#fff", fontSize: 14, fontWeight: "600", textAlign: "center" },
  group: { gap: 8 },
  groupHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  groupTitle: { fontSize: 13, fontWeight: "700", color: C.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: 150, maxWidth: 230, gap: 6 },
  tileImage: { height: 112, borderRadius: 12, overflow: "hidden", backgroundColor: "#E7E6F5" },
  coverBadge: { position: "absolute", top: 7, left: 7, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  coverBadgeText: { fontSize: 10, fontWeight: "800", color: C.primary, letterSpacing: 0.3 },
  tileCaption: { fontSize: 12, fontWeight: "600", color: C.text },
  tileActions: { flexDirection: "row", gap: 6 },
  iconBtn: {
    width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center",
    backgroundColor: "#F6F6FB", borderWidth: 0.5, borderColor: C.border,
  },
  captionEdit: { flexDirection: "row", alignItems: "center", gap: 6 },
  captionInput: {
    flex: 1, minWidth: 0, height: 32, borderRadius: 9, borderWidth: 1, borderColor: "rgba(49,47,184,0.25)", paddingHorizontal: 8,
    fontSize: 12, color: C.text, backgroundColor: "#fff",
  },
});
