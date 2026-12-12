import { useState, type ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { MEDIA_KIND_LABEL, MediaViewer, ProjectCover, focusOf, mediaOfKind, srcOf } from "./media";
import type { MediaKind, Project, ProjectMedia } from "./types";
import { C, Chips, Section } from "./ui";

/** From this window width the collage and grid use their wide layout. */
const WIDE = 600;

function Photo({ item }: { item: ProjectMedia }) {
  const photo = item.kind === "photo";
  return (
    <Image
      source={srcOf(item)}
      style={[s.fill, !photo && s.plan]}
      contentFit={photo ? "cover" : "contain"}
      contentPosition={photo ? focusOf(item) : undefined}
      transition={150}
      cachePolicy="memory-disk"
      accessibilityLabel={item.caption}
    />
  );
}

/**
 * Cover for project list cards with a few more photos next to it.
 * With a single photo, or none, it is just the cover (see ProjectCover). `children` go on the cover.
 */
export function ProjectCollage({ project, children }: { project: Project; children?: ReactNode }) {
  const wide = useWindowDimensions().width >= WIDE;
  const photos = mediaOfKind(project, "photo");
  const tiles = photos.slice(1, wide ? 5 : 4);
  const hidden = photos.length - 1 - tiles.length;
  // Wide: cover on the left, two columns on the right. Phone: cover on top, one row below.
  const columns = wide ? [tiles.slice(0, 2), tiles.slice(2)].filter((c) => c.length) : tiles.map((tile) => [tile]);

  return (
    <View style={[s.collage, wide && s.collageWide]}>
      <ProjectCover project={project} height={wide ? 300 : photos.length ? 220 : 130} radius={0} fade={!!children} style={wide && s.flex}>
        {children}
      </ProjectCover>
      {columns.length ? (
        <View style={[s.collageTiles, wide ? s.flex : s.collageStrip]}>
          {columns.map((column, c) => (
            <View key={c} style={s.collageColumn}>
              {column.map((item) => (
                <View key={item.id} style={s.flex}>
                  <Photo item={item} />
                  {hidden > 0 && item === tiles[tiles.length - 1] ? (
                    <View style={s.more}><Text style={s.moreText}>+{hidden}</Text><Text style={s.moreHint}>photos</Text></View>
                  ) : null}
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Every photo, floor plan and map of a project; tap one to open it full screen. Renders nothing without images. */
export function ProjectGallery({ project }: { project: Project }) {
  const wide = useWindowDimensions().width >= WIDE;
  const kinds = (["photo", "floor_plan", "map"] as MediaKind[]).filter((kind) => mediaOfKind(project, kind).length);
  const [picked, setPicked] = useState<MediaKind>("photo");
  const [open, setOpen] = useState<number | null>(null);
  if (!kinds.length) return null;
  const kind = kinds.includes(picked) ? picked : kinds[0];
  const items = mediaOfKind(project, kind);

  return (
    <Section title={kinds.length > 1 ? "Photos & floor plans" : MEDIA_KIND_LABEL[kind]}>
      {kinds.length > 1 ? (
        <Chips<MediaKind>
          value={kind}
          onChange={setPicked}
          options={kinds.map((value) => ({ value, label: MEDIA_KIND_LABEL[value], count: mediaOfKind(project, value).length }))}
        />
      ) : null}
      <View style={s.grid}>
        {gridRows(items, wide).map((row) => (
          <View key={row[0].id} style={[s.gridRow, { height: kind !== "photo" ? 220 : wide ? 170 : 118 }]}>
            {row.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={s.tile}
                activeOpacity={0.88}
                onPress={() => setOpen(items.indexOf(item))}
                accessibilityRole="button"
                accessibilityLabel={`View ${item.caption || "image"}`}
              >
                <Photo item={item} />
                {item.caption ? (
                  <LinearGradient colors={["transparent", "rgba(18,20,38,0.7)"]} style={s.tileShade}>
                    <Text style={s.tileCaption} numberOfLines={1}>{item.caption}</Text>
                  </LinearGradient>
                ) : null}
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
      <MediaViewer items={items} index={open} onClose={() => setOpen(null)} />
    </Section>
  );
}

/** Rows of alternating length (2/3 on phones, 3/4 on wide screens); each row fills the full width. */
function gridRows(items: ProjectMedia[], wide: boolean): ProjectMedia[][] {
  const short = wide ? 3 : 2;
  const rows: ProjectMedia[][] = [];
  for (let i = 0; i < items.length;) {
    const size = rows.length % 2 ? short + 1 : short;
    rows.push(items.slice(i, i + size));
    i += size;
  }
  // A single leftover picture would be stretched very wide; keep it with the row above.
  if (rows.length > 1 && rows[rows.length - 1].length === 1) rows[rows.length - 2].push(...rows.pop()!);
  return rows;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  fill: { flex: 1, backgroundColor: C.primarySoft },
  plan: { backgroundColor: "#fff" },
  collage: { gap: 4, overflow: "hidden" },
  collageWide: { flexDirection: "row", height: 300 },
  collageTiles: { flexDirection: "row", gap: 4 },
  collageStrip: { height: 84 },
  collageColumn: { flex: 1, gap: 4 },
  more: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(27,25,106,0.62)" },
  moreText: { color: "#fff", fontSize: 20, fontWeight: "700" },
  moreHint: { color: "#fff", fontSize: 11, fontWeight: "600" },
  grid: { gap: 6 },
  gridRow: { flexDirection: "row", gap: 6 },
  tile: { flex: 1, borderRadius: 12, overflow: "hidden" },
  tileShade: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 22, paddingHorizontal: 9, paddingBottom: 7 },
  tileCaption: { color: "#fff", fontSize: 11, fontWeight: "600" },
});
