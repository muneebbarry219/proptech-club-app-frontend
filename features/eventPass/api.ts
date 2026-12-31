import { Platform } from "react-native";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../constants/supabase";

export type ApiFetch = (path: string, options?: RequestInit) => Promise<Response>;

export interface EventPass {
  id: string;
  event_id: string;
  user_id: string;
  full_name: string;
  designation: string;
  company: string;
  photo_url: string;
  created_at: string;
  updated_at: string;
}

export interface PassEvent {
  id: string;
  title: string;
  event_date: string;
  end_date: string | null;
  venue: string | null;
  location: string | null;
  cover_image: string | null;
  is_published: boolean;
  pass_enabled: boolean;
  pass_template_url: string | null;
}

export interface PassReportRow {
  full_name: string;
  designation: string;
  company: string;
  email: string | null;
  whatsapp: string | null;
  created_at: string;
  updated_at: string;
}

const STORAGE_URL = `${SUPABASE_URL}/storage/v1`;
const PASS_PHOTO_BUCKET = "event-passes";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export const PASS_EVENT_FIELDS =
  "id,title,event_date,end_date,venue,location,cover_image,is_published,pass_enabled,pass_template_url";

async function errorMessage(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return body?.message ?? body?.[0]?.message ?? body?.error ?? fallback;
}

/** The current user's pass for an event, or null. Null too before the migration has run. */
export async function fetchMyPass(apiFetch: ApiFetch, eventId: string, userId: string): Promise<EventPass | null> {
  const response = await apiFetch(`/event_passes?event_id=eq.${eventId}&user_id=eq.${userId}&select=*`);
  if (!response.ok) return null;
  const rows = await response.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

/** Signed-in users go through their token, so the admin also sees unpublished events. */
export async function fetchPassEvent(apiFetch: ApiFetch, isAuthenticated: boolean, eventId: string): Promise<PassEvent | null> {
  const path = `/events?id=eq.${eventId}&select=${PASS_EVENT_FIELDS}`;
  const response = isAuthenticated
    ? await apiFetch(path)
    : await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
  if (!response.ok) return null;
  const rows = await response.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

/** The next event with the entry pass turned on, for the home card. */
export async function fetchUpcomingPassEvent(apiFetch: ApiFetch, isAuthenticated: boolean): Promise<PassEvent | null> {
  const path = `/events?pass_enabled=eq.true&is_past=eq.false&order=event_date.asc&limit=5&select=${PASS_EVENT_FIELDS}`;
  const response = isAuthenticated
    ? await apiFetch(path)
    : await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
  if (!response.ok) return null;
  const rows: PassEvent[] = await response.json();
  const now = Date.now();
  return (
    rows.find((row) => {
      const ends = row.end_date ? new Date(row.end_date).getTime() : new Date(row.event_date).getTime() + 86_400_000;
      return ends > now;
    }) ?? null
  );
}

function photoType(uri: string, mime?: string | null) {
  const type = (mime ?? "").toLowerCase();
  if (type.includes("png") || uri.toLowerCase().split("?")[0].endsWith(".png")) return { ext: "png", mime: "image/png" };
  if (type.includes("webp") || uri.toLowerCase().split("?")[0].endsWith(".webp")) return { ext: "webp", mime: "image/webp" };
  return { ext: "jpg", mime: "image/jpeg" };
}

/** Uploads the photo the user picked and returns its public URL. */
export async function uploadPassPhoto(
  apiFetch: ApiFetch,
  getAccessToken: () => string | null,
  localUri: string,
  userId: string,
  eventId: string,
): Promise<string> {
  let uploadedType: { ext: string; mime: string };

  if (Platform.OS === "web") {
    const blob = await (await fetch(localUri)).blob();
    if (blob.size > MAX_PHOTO_BYTES) throw new Error("This photo is larger than 5 MB. Please choose a smaller photo.");
    uploadedType = photoType(localUri, blob.type);
    const response = await apiFetch(`${STORAGE_URL}/object/${PASS_PHOTO_BUCKET}/${userId}/${eventId}.${uploadedType.ext}`, {
      method: "POST",
      headers: { "Content-Type": uploadedType.mime, "x-upsert": "true" },
      body: blob,
    });
    if (!response.ok) throw new Error(await errorMessage(response, "Your photo could not be uploaded."));
  } else {
    const FileSystem = require("expo-file-system/legacy") as typeof import("expo-file-system/legacy");
    const info = await FileSystem.getInfoAsync(localUri);
    if (info.exists && "size" in info && info.size > MAX_PHOTO_BYTES) {
      throw new Error("This photo is larger than 5 MB. Please choose a smaller photo.");
    }
    const token = getAccessToken();
    if (!token) throw new Error("Your session expired. Please sign in again.");
    uploadedType = photoType(localUri);
    const result = await FileSystem.uploadAsync(
      `${STORAGE_URL}/object/${PASS_PHOTO_BUCKET}/${userId}/${eventId}.${uploadedType.ext}`,
      localUri,
      {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          "Content-Type": uploadedType.mime,
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY,
          "x-upsert": "true",
        },
      },
    );
    if (result.status < 200 || result.status >= 300) throw new Error("Your photo could not be uploaded.");
  }

  return `${STORAGE_URL}/object/public/${PASS_PHOTO_BUCKET}/${userId}/${eventId}.${uploadedType.ext}?v=${Date.now()}`;
}

export async function savePass(
  apiFetch: ApiFetch,
  eventId: string,
  values: { fullName: string; designation: string; company: string; photoUrl: string },
): Promise<EventPass> {
  const response = await apiFetch("/rpc/save_event_pass", {
    method: "POST",
    body: JSON.stringify({
      p_event_id: eventId,
      p_full_name: values.fullName,
      p_designation: values.designation,
      p_company: values.company,
      p_photo_url: values.photoUrl,
    }),
  });
  if (!response.ok) throw new Error(await errorMessage(response, "Your pass could not be saved."));
  return response.json();
}

/** Admin: how many passes an event has, or null if it cannot be read. */
export async function countPasses(apiFetch: ApiFetch, eventId: string): Promise<number | null> {
  const response = await apiFetch(`/event_passes?event_id=eq.${eventId}&select=id`, {
    method: "HEAD",
    headers: { Prefer: "count=exact" },
  });
  if (!response.ok) return null;
  const total = response.headers.get("content-range")?.split("/")[1];
  return total && total !== "*" ? Number(total) : null;
}

/** Admin: everyone who made a pass, newest first. */
export async function fetchPassReport(apiFetch: ApiFetch, eventId: string): Promise<PassReportRow[]> {
  const response = await apiFetch("/rpc/event_pass_report", {
    method: "POST",
    body: JSON.stringify({ p_event_id: eventId }),
  });
  if (!response.ok) throw new Error(await errorMessage(response, "The pass list could not be loaded."));
  return response.json();
}
