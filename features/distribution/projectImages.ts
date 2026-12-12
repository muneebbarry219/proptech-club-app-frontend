import type { ImageSourcePropType } from "react-native";
import { SUPABASE_URL } from "../../constants/supabase";
import type { ImageCategory, Project } from "./types";

/** A picture ready to show, whether uploaded to Supabase or shipped with the app. */
export interface ProjectImage {
  source: ImageSourcePropType;
  caption: string;
  category: ImageCategory;
  /** Vertical focus (0–100) when the picture is cropped, e.g. 35 keeps more of the top. Default 50. */
  focusY?: number;
}

/**
 * Starter pictures shipped with the app, used only until the project has uploaded pictures.
 * The developer moves them online from the project page ("Move pictures online").
 * New projects don't need an entry here: pictures are uploaded in the app.
 * `match` is tested against the project name saved in the database.
 */
const GALLERIES: Array<{ match: RegExp; images: ProjectImage[] }> = [
  {
    // Grove Residency (Dolmen Group)
    match: /\bgrove\b/i,
    images: [
      { source: require("../../assets/projects/grove-residency/01-tower-aerial.jpg"), caption: "Aerial view", category: "Exterior", focusY: 35 },
      { source: require("../../assets/projects/grove-residency/03-living-room.jpg"), caption: "Living room", category: "Interiors" },
      { source: require("../../assets/projects/grove-residency/08-kids-play-area.jpg"), caption: "Kids play area", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/07-residents-lounge.jpg"), caption: "Lounge", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/05-bedroom.jpg"), caption: "Bedroom", category: "Interiors" },
      { source: require("../../assets/projects/grove-residency/06-gardens.jpg"), caption: "Landscaped gardens", category: "Exterior" },
      { source: require("../../assets/projects/grove-residency/04-dining-room.jpg"), caption: "Dining room", category: "Interiors" },
      { source: require("../../assets/projects/grove-residency/02-towers.jpg"), caption: "Towers", category: "Exterior" },
      { source: require("../../assets/projects/grove-residency/09-gym.jpg"), caption: "Gym", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/10-prayer-hall.jpg"), caption: "Prayer hall", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/11-community-hall.jpg"), caption: "Community hall", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/12-garden-walkway.jpg"), caption: "Garden walkway", category: "Exterior" },
      { source: require("../../assets/projects/grove-residency/13-lounge-seating.jpg"), caption: "Lounge seating", category: "Amenities" },
      { source: require("../../assets/projects/grove-residency/14-kids-activity-tables.jpg"), caption: "Kids activity tables", category: "Amenities" },
    ],
  },
];

export type ProjectPictures = Pick<Project, "name" | "photos">;

export function builtInImages(project: Pick<Project, "name">): ProjectImage[] {
  return GALLERIES.find((g) => g.match.test(project.name))?.images ?? [];
}

export const photoUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/project-images/${path}`;

/** Pictures for a project, cover first: the uploaded ones, otherwise the starter set. Empty when there are none. */
export function projectImages(project: ProjectPictures): ProjectImage[] {
  if (!project.photos.length) return builtInImages(project);
  return project.photos.map((p) => ({
    source: { uri: photoUrl(p.path) }, caption: p.caption || p.category, category: p.category, focusY: p.focusY,
  }));
}
