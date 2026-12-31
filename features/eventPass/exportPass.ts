import type { RefObject } from "react";
import { Platform, type View } from "react-native";
import {
  DEFAULT_PASS_TEMPLATE,
  PASS_HEIGHT,
  PASS_NAME,
  PASS_PHOTO,
  PASS_SUBTITLE,
  PASS_TEXT_COLOR,
  PASS_WIDTH,
  canvasFont,
} from "./layout";

export interface PassImageData {
  templateUrl: string | null;
  photoUrl: string;
  name: string;
  subtitle: string;
}

export function passFileName(eventTitle: string) {
  const slug = eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
  return `${slug}-entry-pass.png`;
}

// ── Web: draw the pass on a canvas and download it ─────────────

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("An image for the pass could not be loaded."));
    image.src = src;
  });
}

function defaultTemplateUrl() {
  const { Asset } = require("expo-asset") as typeof import("expo-asset");
  return Asset.fromModule(DEFAULT_PASS_TEMPLATE).uri;
}

function drawLine(context: CanvasRenderingContext2D, text: string, spec: typeof PASS_NAME) {
  let size = spec.size;
  context.font = canvasFont(size, spec.family);
  while (size > spec.minSize && context.measureText(text).width > spec.maxWidth) {
    size -= 2;
    context.font = canvasFont(size, spec.family);
  }
  let line = text;
  if (context.measureText(line).width > spec.maxWidth) {
    while (line.length > 1 && context.measureText(`${line}…`).width > spec.maxWidth) line = line.slice(0, -1);
    line = `${line.trimEnd()}…`;
  }
  context.fillText(line, PASS_WIDTH / 2, spec.cy);
}

async function drawPassOnCanvas(data: PassImageData): Promise<HTMLCanvasElement> {
  await Promise.all(
    [canvasFont(PASS_NAME.size, PASS_NAME.family), canvasFont(PASS_SUBTITLE.size, PASS_SUBTITLE.family)].map((font) =>
      document.fonts?.load(font).catch(() => undefined),
    ),
  );
  const [template, photo] = await Promise.all([loadImage(data.templateUrl ?? defaultTemplateUrl()), loadImage(data.photoUrl)]);

  const canvas = document.createElement("canvas");
  canvas.width = PASS_WIDTH;
  canvas.height = PASS_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot create the pass image.");

  // Background, stretched to cover like the preview.
  const bgScale = Math.max(PASS_WIDTH / template.width, PASS_HEIGHT / template.height);
  const bgW = template.width * bgScale;
  const bgH = template.height * bgScale;
  context.drawImage(template, (PASS_WIDTH - bgW) / 2, (PASS_HEIGHT - bgH) / 2, bgW, bgH);

  // Photo, cropped to the circle.
  const { cx, cy, r } = PASS_PHOTO;
  const photoScale = Math.max((2 * r) / photo.width, (2 * r) / photo.height);
  const photoW = photo.width * photoScale;
  const photoH = photo.height * photoScale;
  context.save();
  context.beginPath();
  context.arc(cx, cy, r, 0, Math.PI * 2);
  context.closePath();
  context.clip();
  context.drawImage(photo, cx - photoW / 2, cy - photoH / 2, photoW, photoH);
  context.restore();

  context.fillStyle = PASS_TEXT_COLOR;
  context.textAlign = "center";
  context.textBaseline = "middle";
  drawLine(context, data.name.trim(), PASS_NAME);
  drawLine(context, data.subtitle.trim(), PASS_SUBTITLE);
  return canvas;
}

async function downloadOnWeb(data: PassImageData, fileName: string) {
  const canvas = await drawPassOnCanvas(data);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The pass image could not be created.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ── Phones: capture the full-size pass view ────────────────────

async function captureOnPhone(viewRef: RefObject<View | null>) {
  const { captureRef } = require("react-native-view-shot") as typeof import("react-native-view-shot");
  if (!viewRef.current) throw new Error("The pass is not ready yet. Please try again.");
  return captureRef(viewRef, { format: "png", quality: 1, result: "tmpfile", width: PASS_WIDTH, height: PASS_HEIGHT });
}

/**
 * Saves the pass: a PNG download on web, the photo gallery on phones.
 * Returns "shared" when a phone had no gallery access and opened the share sheet instead.
 */
export async function savePassImage(
  data: PassImageData,
  viewRef: RefObject<View | null>,
  fileName: string,
): Promise<"downloaded" | "saved" | "shared"> {
  if (Platform.OS === "web") {
    await downloadOnWeb(data, fileName);
    return "downloaded";
  }
  const uri = await captureOnPhone(viewRef);
  const MediaLibrary = require("expo-media-library") as typeof import("expo-media-library");
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (permission.granted) {
    await MediaLibrary.saveToLibraryAsync(uri);
    return "saved";
  }
  await sharePassFile(uri);
  return "shared";
}

/** Phones: opens the share sheet (WhatsApp, LinkedIn, Files) with the pass. */
export async function sharePassImage(viewRef: RefObject<View | null>) {
  await sharePassFile(await captureOnPhone(viewRef));
}

async function sharePassFile(uri: string) {
  const Sharing = require("expo-sharing") as typeof import("expo-sharing");
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Share your entry pass", UTI: "public.png" });
}
