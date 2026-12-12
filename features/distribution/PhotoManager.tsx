import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { CloudUpload, ImagePlus, Star, Trash2 } from "lucide-react-native";
import { pickPhotos, readBuiltInPhoto } from "./photoFile";
import { builtInImages, photoUrl } from "./projectImages";
import { MAX_PHOTOS, type NewPhoto } from "./remote";
import { useDistribution } from "./store";
import { IMAGE_CATEGORIES, type ImageCategory, type Project, type ProjectPhoto } from "./types";
import { Button, C, Card, Chips, Field, Muted, Row, Strong, confirmAction, notify } from "./ui";

const CATEGORY_OPTIONS = IMAGE_CATEGORIES.map((value) => ({ value, label: value }));

/** Upload, caption, reorder and delete a project's pictures. For the project's developer and LandTrack admins. */
export function PhotoManager({ project }: { project: Project }) {
  const { state, act, busy } = useDistribution();
  const [category, setCategory] = useState<ImageCategory>("Exterior");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const photos = project.photos;
  const builtIn = builtInImages(project);
  const working = busy || preparing;

  if (!state.photosReady) {
    return (
      <Card style={styles.notice}>
        <Strong>Picture upload is not switched on yet</Strong>
        <Muted style={styles.noticeText}>LandTrack needs to run the project pictures SQL in Supabase once. Then refresh this page.</Muted>
      </Card>
    );
  }

  const add = async (prepare: () => Promise<NewPhoto[]>, done: (count: number) => string) => {
    setPreparing(true);
    try {
      const items = await prepare();
      if (items.length) await act((api) => api.addPhotos(project.id, items), done(items.length));
    } catch (e) {
      notify("Not possible", e instanceof Error ? e.message : String(e));
    } finally {
      setPreparing(false);
    }
  };

  // Uploading one new picture would replace the whole starter set, so it is moved online first.
  if (!photos.length && builtIn.length) {
    return (
      <Card style={{ gap: 10 }}>
        <Strong>Move pictures online</Strong>
        <Muted>
          These {builtIn.length} pictures are stored inside the app. Move them to online storage once, then you can add,
          rename and delete pictures here without a new app version.
        </Muted>
        <Button
          icon={CloudUpload}
          disabled={working}
          label={working ? "Uploading…" : `Move ${builtIn.length} pictures online`}
          onPress={() => void add(
            () => Promise.all(builtIn.map(async (image) => ({
              file: await readBuiltInPhoto(image.source, `${image.caption}.jpg`),
              caption: image.caption, category: image.category, focusY: image.focusY,
            }))),
            (count) => `${count} pictures are now online`,
          )}
        />
      </Card>
    );
  }

  const editing = photos.find((p) => p.id === editingId);

  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Strong>Add pictures to</Strong>
        <Muted>{photos.length} of {MAX_PHOTOS}</Muted>
      </Row>
      <Chips<ImageCategory> value={category} onChange={setCategory} options={CATEGORY_OPTIONS} />
      <TouchableOpacity
        style={[styles.drop, working && { opacity: 0.5 }]}
        disabled={working}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Choose pictures"
        onPress={() => void add(
          async () => (await pickPhotos()).map((file) => ({ file, caption: "", category })),
          (count) => (count === 1 ? "Picture added" : `${count} pictures added`),
        )}
      >
        <ImagePlus size={24} color={C.primary} />
        <Text style={styles.dropTitle}>{working ? "Uploading…" : "Choose pictures"}</Text>
        <Muted>JPG, PNG or WEBP. You can choose several at once.</Muted>
      </TouchableOpacity>

      {photos.length ? (
        <>
          <Muted>Tap a picture to rename it, make it the cover or delete it.</Muted>
          <View style={styles.grid}>
            {photos.map((photo, i) => (
              <TouchableOpacity
                key={photo.id}
                onPress={() => setEditingId(photo.id === editingId ? null : photo.id)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${photo.caption || photo.category}`}
                style={[styles.item, photo.id === editingId && styles.itemActive]}
              >
                <Image source={{ uri: photoUrl(photo.path) }} style={styles.image} contentFit="cover" />
                {i === 0 ? <Text style={styles.cover}>Cover</Text> : null}
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {editing ? (
        <PhotoEditor
          key={editing.id}
          photo={editing}
          isCover={editing.id === photos[0].id}
          disabled={working}
          onSave={(input) => void act((api) => api.updatePhoto(editing.id, input)).then((ok) => { if (ok) setEditingId(null); })}
          onCover={() => void act((api) => api.setCoverPhoto(project.id, editing.id))}
          onDelete={() => confirmAction("Delete picture?", "It is removed for you and all brokers. This cannot be undone.", "Delete", () => {
            void act((api) => api.removePhoto(editing)).then((ok) => { if (ok) setEditingId(null); });
          })}
        />
      ) : null}
    </Card>
  );
}

function PhotoEditor({ photo, isCover, disabled, onSave, onCover, onDelete }: {
  photo: ProjectPhoto;
  isCover: boolean;
  disabled: boolean;
  onSave: (input: { caption: string; category: ImageCategory }) => void;
  onCover: () => void;
  onDelete: () => void;
}) {
  const [caption, setCaption] = useState(photo.caption);
  const [category, setCategory] = useState(photo.category);
  return (
    <View style={styles.editor}>
      <Field label="Picture name" value={caption} onChangeText={setCaption} placeholder="e.g. Living room" />
      <Chips<ImageCategory> value={category} onChange={setCategory} options={CATEGORY_OPTIONS} />
      <Row style={{ flexWrap: "wrap" }}>
        <Button small label="Save" disabled={disabled} onPress={() => onSave({ caption, category })} />
        {!isCover ? <Button small variant="secondary" icon={Star} label="Make cover" disabled={disabled} onPress={onCover} /> : null}
        <Button small variant="danger" icon={Trash2} label="Delete" disabled={disabled} onPress={onDelete} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" },
  noticeText: { marginTop: 4 },
  drop: {
    alignItems: "center", gap: 4, paddingVertical: 20, paddingHorizontal: 12, borderRadius: 14,
    borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(49,47,184,0.3)", backgroundColor: "#FAFAFF",
  },
  dropTitle: { fontSize: 14, fontWeight: "600", color: C.primary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: { width: 84, height: 68, borderRadius: 12, overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: C.primarySoft },
  itemActive: { borderColor: C.primary },
  image: { flex: 1 },
  cover: {
    position: "absolute", left: 4, top: 4, color: "#fff", fontSize: 10, fontWeight: "600", overflow: "hidden",
    backgroundColor: "rgba(27,25,106,0.85)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },
  editor: { gap: 10, padding: 12, borderRadius: 14, backgroundColor: "#F8F8FC" },
});
