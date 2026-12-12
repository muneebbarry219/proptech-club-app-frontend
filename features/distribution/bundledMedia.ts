import type { ProjectMedia } from "./types";

/**
 * Images shipped inside the app for projects whose photos are not uploaded yet
 * (taken from the developers' brochures). Uploaded photos replace them; the developer
 * copies these online first from the project page ("Move pictures online").
 */
const BUNDLED: Record<string, Array<{ kind: ProjectMedia["kind"]; caption: string; asset: number; focusY?: number }>> = {
  "ayra blessings": [
    { kind: "photo", caption: "Building exterior", asset: require("../../assets/distribution/projects/ayra-blessings/photo-building-exterior.jpg") },
    { kind: "floor_plan", caption: "Type A", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-a.jpg") },
    { kind: "floor_plan", caption: "Type B", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-b.jpg") },
    { kind: "floor_plan", caption: "Type C", asset: require("../../assets/distribution/projects/ayra-blessings/floor_plan-type-c.jpg") },
    { kind: "map", caption: "Route map", asset: require("../../assets/distribution/projects/ayra-blessings/map-route-map.jpg") },
  ],
  "grove residency": [
    { kind: "photo", caption: "Aerial view", asset: require("../../assets/distribution/projects/grove-residency/photo-tower-aerial.jpg"), focusY: 35 },
    { kind: "photo", caption: "Living room", asset: require("../../assets/distribution/projects/grove-residency/photo-living-room.jpg") },
    { kind: "photo", caption: "Children's play area", asset: require("../../assets/distribution/projects/grove-residency/photo-kids-play-area.jpg") },
    { kind: "photo", caption: "Cafe", asset: require("../../assets/distribution/projects/grove-residency/photo-residents-lounge.jpg") },
    { kind: "photo", caption: "Master bedroom", asset: require("../../assets/distribution/projects/grove-residency/photo-bedroom.jpg") },
    { kind: "photo", caption: "Elevated garden", asset: require("../../assets/distribution/projects/grove-residency/photo-gardens.jpg") },
    { kind: "photo", caption: "Dining area", asset: require("../../assets/distribution/projects/grove-residency/photo-dining-room.jpg") },
    { kind: "photo", caption: "Towers", asset: require("../../assets/distribution/projects/grove-residency/photo-towers.jpg") },
    { kind: "photo", caption: "Gym", asset: require("../../assets/distribution/projects/grove-residency/photo-gym.jpg") },
    { kind: "photo", caption: "Prayer hall", asset: require("../../assets/distribution/projects/grove-residency/photo-prayer-hall.jpg") },
    { kind: "photo", caption: "Community hall", asset: require("../../assets/distribution/projects/grove-residency/photo-community-hall.jpg") },
    { kind: "photo", caption: "Garden walkway", asset: require("../../assets/distribution/projects/grove-residency/photo-garden-walkway.jpg") },
    { kind: "photo", caption: "Cafe seating", asset: require("../../assets/distribution/projects/grove-residency/photo-lounge-seating.jpg") },
    { kind: "photo", caption: "Children's activity tables", asset: require("../../assets/distribution/projects/grove-residency/photo-kids-activity-tables.jpg") },
    { kind: "floor_plan", caption: "Tower A", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-a.jpg") },
    { kind: "floor_plan", caption: "Tower B", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-b.jpg") },
    { kind: "floor_plan", caption: "Tower C", asset: require("../../assets/distribution/projects/grove-residency/floor_plan-tower-c.jpg") },
  ],
};

/** Built-in images for a project, matched by its name (case-insensitive). */
export function bundledMediaFor(projectName: string): ProjectMedia[] {
  const items = BUNDLED[projectName.trim().toLowerCase()] ?? [];
  return items.map((m, i) => ({
    id: `bundled-${i}`, kind: m.kind, caption: m.caption, path: "", url: "", sort: i, asset: m.asset, focusY: m.focusY, bundled: true,
  }));
}
