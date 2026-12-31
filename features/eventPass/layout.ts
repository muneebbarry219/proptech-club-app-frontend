import { Platform } from "react-native";

/**
 * Where the photo and text sit on the 1280 x 1600 pass. A designer's
 * background must leave the photo circle and the text band below it empty.
 */
export const PASS_WIDTH = 1280;
export const PASS_HEIGHT = 1600;
export const PASS_PHOTO = { cx: 640, cy: 700, r: 200 };
export const PASS_NAME = { cy: 1000, size: 64, minSize: 36, maxWidth: 1080, family: "Outfit_700Bold" };
export const PASS_SUBTITLE = { cy: 1072, size: 40, minSize: 24, maxWidth: 1120, family: "Outfit_400Regular" };
export const PASS_TEXT_COLOR = "#FFFFFF";

export const PASS_FIELD_MAX = 80;

export const DEFAULT_PASS_TEMPLATE = require("../../assets/events/pass-template-default.png");
/** Banner for a pass event that has no cover picture yet. */
export const DEFAULT_CONVENTION_COVER = require("../../assets/events/convention-cover-default.jpg");

export function passSubtitle(designation: string, company: string) {
  return [designation.trim(), company.trim()].filter(Boolean).join(" - ");
}

/** Canvas font string, with fallbacks in case the app font has not loaded. */
export function canvasFont(size: number, family: string) {
  return `${size}px ${family}, Arial, sans-serif`;
}

let measureCanvas: HTMLCanvasElement | null = null;

/**
 * The largest size from `size` down to `minSize` at which `text` fits
 * `maxWidth`, measured on a canvas. Web only: phones shrink the text with
 * adjustsFontSizeToFit instead, and get `size` back from here.
 */
export function fitFontSize(text: string, spec: { size: number; minSize: number; maxWidth: number; family: string }) {
  if (Platform.OS !== "web" || typeof document === "undefined" || !text) return spec.size;
  measureCanvas = measureCanvas ?? document.createElement("canvas");
  const context = measureCanvas.getContext("2d");
  if (!context) return spec.size;
  for (let size = spec.size; size > spec.minSize; size -= 2) {
    context.font = canvasFont(size, spec.family);
    if (context.measureText(text).width <= spec.maxWidth) return size;
  }
  return spec.minSize;
}
