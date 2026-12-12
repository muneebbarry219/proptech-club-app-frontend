import { useRef, useState } from "react";
import { FlatList, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type StyleProp } from "react-native";
import { Image, type ImageStyle } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { projectImages, type ProjectImage, type ProjectPictures } from "./projectImages";
import type { ImageCategory } from "./types";
import { C, Chips, Section } from "./ui";

/** Captions can repeat, so pictures are keyed by their file. */
const imageKey = (image: ProjectImage) => JSON.stringify(image.source);

/** From this window width the collage and grid use their wide layout. */
const WIDE = 600;

function Photo({ image, style }: { image: ProjectImage; style: StyleProp<ImageStyle> }) {
  return (
    <Image
      source={image.source}
      style={style}
      contentFit="cover"
      contentPosition={{ left: "50%", top: `${image.focusY ?? 50}%` }}
      transition={150}
      accessibilityLabel={image.caption}
    />
  );
}

/** Collage for project list cards. Renders nothing when the project has no pictures. */
export function ProjectCover({ project }: { project: ProjectPictures }) {
  const wide = useWindowDimensions().width >= WIDE;
  const images = projectImages(project);
  if (!images.length) return null;
  const [cover, ...rest] = images;
  const tiles = rest.slice(0, wide ? 4 : 3);
  const hidden = images.length - 1 - tiles.length;
  // Wide: cover on the left, two columns on the right. Phone: cover on top, one row below.
  const columns = wide ? [tiles.slice(0, 2), tiles.slice(2)].filter((c) => c.length) : tiles.map((tile) => [tile]);

  return (
    <View style={[s.collage, wide && s.collageWide]}>
      <Photo image={cover} style={wide ? s.fill : s.collageCover} />
      {columns.length ? (
        <View style={[s.collageTiles, wide ? s.fill : s.collageStrip]}>
          {columns.map((column, c) => (
            <View key={c} style={s.collageColumn}>
              {column.map((image) => (
                <View key={imageKey(image)} style={s.fill}>
                  <Photo image={image} style={s.fill} />
                  {hidden > 0 && image === tiles[tiles.length - 1] ? (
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

/**
 * Large picture plus all the others; tap any picture to open it full screen.
 * `compact` shows a single thumbnail strip instead of the full photo grid.
 */
export function ProjectGallery({ project, compact }: { project: ProjectPictures; compact?: boolean }) {
  const images = projectImages(project);
  const wide = useWindowDimensions().width >= WIDE;
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<"all" | ImageCategory>("all");
  if (!images.length) return null;
  // The list gets shorter when the developer removes a picture.
  const index = Math.min(selected, images.length - 1);
  const current = images[index];
  const step = (by: number) => setSelected((index + by + images.length) % images.length);
  const openImage = (image: ProjectImage) => {
    setSelected(images.indexOf(image));
    setOpen(true);
  };
  const categories = Array.from(new Set(images.map((i) => i.category)));
  const filtered = images.filter((i) => i.category === category);
  const shown = filtered.length ? filtered : images;

  return (
    <View style={s.gallery}>
      <View>
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${current.caption} full screen`}
        >
          <Photo image={current} style={[s.hero, wide && s.heroWide]} />
          <LinearGradient colors={["transparent", "rgba(18,20,38,0.75)"]} style={s.shade}>
            <View style={{ flex: 1 }}>
              {current.caption !== current.category ? <Text style={s.heroCategory}>{current.category}</Text> : null}
              <Text style={s.heroCaption}>{current.caption}</Text>
            </View>
            <View style={s.count}>
              <Images size={12} color="#fff" />
              <Text style={s.countText}>{index + 1} / {images.length}</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
        {images.length > 1 ? (
          <>
            <TouchableOpacity onPress={() => step(-1)} style={[s.round, s.heroArrow, { left: 12 }]} accessibilityRole="button" accessibilityLabel="Show previous picture">
              <ChevronLeft size={22} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => step(1)} style={[s.round, s.heroArrow, { right: 12 }]} accessibilityRole="button" accessibilityLabel="Show next picture">
              <ChevronRight size={22} color="#fff" />
            </TouchableOpacity>
          </>
        ) : null}
      </View>

      {compact ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.thumbs}>
          {images.map((image, i) => (
            <TouchableOpacity
              key={imageKey(image)}
              onPress={() => setSelected(i)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={image.caption}
              accessibilityState={{ selected: i === index }}
            >
              <Photo image={image} style={[s.thumb, i === index && s.thumbActive]} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : (
        <Section title="Photo gallery">
          <Chips<"all" | ImageCategory>
            value={filtered.length ? category : "all"}
            onChange={setCategory}
            options={[
              { value: "all", label: "All photos", count: images.length },
              ...categories.map((c) => ({ value: c, label: c, count: images.filter((i) => i.category === c).length })),
            ]}
          />
          <View style={s.grid}>
            {gridRows(shown, wide).map((row) => (
              <View key={imageKey(row[0])} style={[s.gridRow, { height: wide ? 170 : 118 }]}>
                {row.map((image) => (
                  <TouchableOpacity
                    key={imageKey(image)}
                    style={s.tile}
                    activeOpacity={0.88}
                    onPress={() => openImage(image)}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${image.caption}`}
                  >
                    <Photo image={image} style={s.fill} />
                    <LinearGradient colors={["transparent", "rgba(18,20,38,0.7)"]} style={s.tileShade}>
                      <Text style={s.tileCaption} numberOfLines={1}>{image.caption}</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                ))}
              </View>
            ))}
          </View>
        </Section>
      )}
      {open ? <Viewer images={images} index={index} onChange={setSelected} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

/** Rows of alternating length (2/3 on phones, 3/4 on wide screens); each row fills the full width. */
function gridRows(images: ProjectImage[], wide: boolean): ProjectImage[][] {
  const short = wide ? 3 : 2;
  const rows: ProjectImage[][] = [];
  for (let i = 0; i < images.length;) {
    const size = rows.length % 2 ? short + 1 : short;
    rows.push(images.slice(i, i + size));
    i += size;
  }
  // A single leftover picture would be stretched very wide; keep it with the row above.
  if (rows.length > 1 && rows[rows.length - 1].length === 1) rows[rows.length - 2].push(...rows.pop()!);
  return rows;
}

function Viewer({ images, index, onChange, onClose }: {
  images: ProjectImage[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<ProjectImage>>(null);
  const go = (next: number) => list.current?.scrollToIndex({ index: next, animated: true });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.viewer}>
        <FlatList
          // Remount on rotation / window resize so the open picture stays aligned.
          key={width}
          ref={list}
          data={images}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={imageKey}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const next = Math.round(e.nativeEvent.contentOffset.x / width);
            if (next !== index && next >= 0 && next < images.length) onChange(next);
          }}
          renderItem={({ item }) => (
            <Image source={item.source} style={{ width, height }} contentFit="contain" accessibilityLabel={item.caption} />
          )}
        />
        <TouchableOpacity onPress={onClose} style={[s.round, { top: insets.top + 14, right: 14 }]} accessibilityRole="button" accessibilityLabel="Close">
          <X size={20} color="#fff" />
        </TouchableOpacity>
        {index > 0 ? (
          <TouchableOpacity onPress={() => go(index - 1)} style={[s.round, { left: 14, top: height / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Previous picture">
            <ChevronLeft size={22} color="#fff" />
          </TouchableOpacity>
        ) : null}
        {index < images.length - 1 ? (
          <TouchableOpacity onPress={() => go(index + 1)} style={[s.round, { right: 14, top: height / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Next picture">
            <ChevronRight size={22} color="#fff" />
          </TouchableOpacity>
        ) : null}
        <Text style={[s.viewerCaption, { bottom: insets.bottom + 20 }]}>{images[index].caption} · {index + 1} / {images.length}</Text>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.primarySoft },
  collage: { gap: 4, marginBottom: 12, borderRadius: 14, overflow: "hidden" },
  collageWide: { flexDirection: "row", height: 340 },
  collageCover: { width: "100%", aspectRatio: 1.45, backgroundColor: C.primarySoft },
  collageTiles: { flexDirection: "row", gap: 4 },
  collageStrip: { height: 84 },
  collageColumn: { flex: 1, gap: 4 },
  more: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(27,25,106,0.62)" },
  moreText: { color: "#fff", fontSize: 20, fontWeight: "700" },
  moreHint: { color: "#fff", fontSize: 11, fontWeight: "600" },
  gallery: { gap: 12 },
  hero: { width: "100%", aspectRatio: 1.2, borderRadius: 18, backgroundColor: C.primarySoft },
  heroWide: { aspectRatio: 1.6 },
  heroArrow: { top: "50%", marginTop: -20 },
  shade: {
    position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 48, paddingHorizontal: 16, paddingBottom: 14,
    flexDirection: "row", alignItems: "flex-end", borderBottomLeftRadius: 18, borderBottomRightRadius: 18,
  },
  heroCategory: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "600" },
  heroCaption: { color: "#fff", fontSize: 19, fontWeight: "700" },
  count: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  countText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  grid: { gap: 6 },
  gridRow: { flexDirection: "row", gap: 6 },
  tile: { flex: 1, borderRadius: 12, overflow: "hidden" },
  tileShade: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 22, paddingHorizontal: 9, paddingBottom: 7 },
  tileCaption: { color: "#fff", fontSize: 11, fontWeight: "600" },
  thumbs: { gap: 8 },
  thumb: { width: 68, height: 56, borderRadius: 10, borderWidth: 2, borderColor: "transparent", backgroundColor: C.primarySoft },
  thumbActive: { borderColor: C.primary },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)" },
  round: { position: "absolute", width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)" },
  viewerCaption: { position: "absolute", left: 0, right: 0, textAlign: "center", color: "#fff", fontSize: 13, fontWeight: "600" },
});
