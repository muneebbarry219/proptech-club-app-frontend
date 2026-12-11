import type { ProjectMedia } from "./types";

/**
 * Images shipped inside the app for projects whose photos are not uploaded yet
 * (taken from the developers' brochures). Uploaded photos replace them.
 */
const BUNDLED: Record<string, Array<{ kind: ProjectMedia["kind"]; caption: string; asset: number }>> = {
  "ayra blessings": [
    { kind: "photo", caption: "Building exterior", asset: require("../../assets/distribution/projects/ayra-blessings/photo-building-exterior.jpg") },
    { kind: "floor_plan", caption: "Type A", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-a.jpg") },
    { kind: "floor_plan", caption: "Type B", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-b.jpg") },
    { kind: "floor_plan", caption: "Type C", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-c.jpg") },
    { kind: "map", caption: "Route map", asset: require("../../assets/distribution/projects/ayra-blessings/map-route-map.jpg") },
  ],
  "grove residency": [
    { kind: "photo", caption: "Aerial view", asset: require("../../assets/distribution/projects/grove-residency/photo-aerial-view.jpg") },
    { kind: "photo", caption: "Towers", asset: require("../../assets/distribution/projects/grove-residency/photo-towers.jpg") },
    { kind: "photo", caption: "Elevated garden", asset: require("../../assets/distribution/projects/grove-residency/photo-elevated-garden.jpg") },
    { kind: "photo", caption: "Living room", asset: require("../../assets/distribution/projects/grove-residency/photo-living-room.jpg") },
    { kind: "photo", caption: "Master bedroom", asset: require("../../assets/distribution/projects/grove-residency/photo-master-bedroom.jpg") },
    { kind: "photo", caption: "Dining area", asset: require("../../assets/distribution/projects/grove-residency/photo-dining-area.jpg") },
    { kind: "photo", caption: "Cafe", asset: require("../../assets/distribution/projects/grove-residency/photo-cafe.jpg") },
    { kind: "photo", caption: "Children's play area", asset: require("../../assets/distribution/projects/grove-residency/photo-children-s-play-area.jpg") },
    { kind: "photo", caption: "Tower view", asset: require("../../assets/distribution/projects/grove-residency/photo-tower-view.jpg") },
    { kind: "floor_plan", caption: "Tower A", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-a.jpg") },
    { kind: "floor_plan", caption: "Tower B", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-b.jpg") },
    { kind: "floor_plan", caption: "Tower C", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-c.jpg") },
  ],
};

/** Built-in images for a project, matched by its name (case-insensitive). */
export function bundledMediaFor(projectName: string): ProjectMedia[] {
  const items = BUNDLED[projectName.trim().toLowerCase()] ?? [];
  return items.map((m, i) => ({
    id: `bundled-${i}`, kind: m.kind, caption: m.caption, path: "", url: "", sort: i, asset: m.asset, bundled: true,
  }));
}
