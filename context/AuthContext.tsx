import {
  createContext, useContext, useState,
  useEffect, useRef, useCallback, type ReactNode,
} from "react";
import { AppState } from "react-native";
import { storage } from "../utils/storage";
import { SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_URL, DB_URL } from "../constants/supabase";
import { fetchWithTimeout, TimeoutError } from "../utils/fetchWithTimeout";
import { subscribeToLiveUpdates } from "../utils/liveUpdates";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type UserRole =
  | "real_estate_developer"
  | "investor"
  | "banker_financial_institution"
  | "proptech_technology"
  | "broker_consultant"
  | "architect_designer"
  | "academia";
type BackendUserRole = "developer" | "investor" | "broker" | "architect" | "tech";
export type UserLocation = "karachi" | "lahore" | "islamabad" | "uae" | "ksa" | "other";
export type MembershipTier = "free" | "starter" | "professional" | "enterprise";

export interface Profile {
  id: string;
  full_name: string;
  company: string | null;
  role: UserRole | null;
  current_focus: string | null;
  looking_for: string[];
  location: UserLocation;
  whatsapp: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface Membership {
  tier: MembershipTier;
  status: "active" | "expired" | "cancelled";
  expires_at: string | null;
}

interface StoredSession {
  user: { id: string; email: string };
  access_token: string;
  refresh_token: string;
}

interface AuthContextType {
  user: { id: string; email: string } | null;
  profile: Profile | null;
  membership: Membership | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  connectionSyncTick: number;
  messageSyncTick: number;
  profileSyncTick: number;
  signUp: (email: string, password: string) => Promise<{ error?: string }>;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error?: string }>;
  createProfile: (data: Omit<Profile, "id" | "is_verified" | "created_at">) => Promise<{ error?: string }>;
  updateProfile: (data: Partial<Profile>) => Promise<{ error?: string }>;
  refreshProfile: () => Promise<void>;
  notifyConnectionChanged: () => void;
  /** Call after changing messages (e.g. marking them read) so badges update at once. */
  notifyMessageChanged: () => void;
  apiFetch: (path: string, options?: RequestInit) => Promise<Response>;
  getAccessToken: () => string | null;
}

// ─────────────────────────────────────────────────────────────
// Storage key
// ─────────────────────────────────────────────────────────────

const SESSION_KEY = "proptech_club_session_v2";

/**
 * How often connections and messages are checked again. New ones arrive at once through
 * live updates; this only covers a lost connection, so keep it slow: every open phone
 * sends these requests to the database.
 */
const BACKUP_SYNC_MS = 60_000;
/** Reads give up after this long; writes and uploads are never cut off. */
const READ_TIMEOUT_MS = 30_000;

// ─────────────────────────────────────────────────────────────
// Supabase auth helpers
// ─────────────────────────────────────────────────────────────

const authHeaders = {
  "Content-Type": "application/json",
  apikey: SUPABASE_ANON_KEY,
};

function logBackendPayload(url: string, method: string, body?: unknown) {
  // Never log bodies: they carry passwords, tokens and personal data.
  if (body === undefined || !__DEV__) return;
  console.log("[Backend Request]", { method, url: url.split("?")[0] });
}

async function supabaseSignUp(email: string, password: string) {
  const payload = { email, password };
  logBackendPayload(`${AUTH_URL}/signup`, "POST", payload);
  const res = await fetchWithTimeout(`${AUTH_URL}/signup`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify(payload),
  });
  return { res, data: await res.json() };
}

async function supabaseSignIn(email: string, password: string) {
  const payload = { email, password };
  logBackendPayload(`${AUTH_URL}/token?grant_type=password`, "POST", payload);
  const res = await fetchWithTimeout(`${AUTH_URL}/token?grant_type=password`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify(payload),
  });
  return { res, data: await res.json() };
}

async function supabaseRefresh(refresh_token: string) {
  const payload = { refresh_token };
  logBackendPayload(`${AUTH_URL}/token?grant_type=refresh_token`, "POST", payload);
  const res = await fetchWithTimeout(`${AUTH_URL}/token?grant_type=refresh_token`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.access_token
    ? { access_token: data.access_token, refresh_token: data.refresh_token }
    : null;
}

// ─────────────────────────────────────────────────────────────
// DB helpers — direct Supabase REST calls
// ─────────────────────────────────────────────────────────────

function dbHeaders(token: string) {
  return {
    "Content-Type": "application/json",
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    Prefer: "return=representation",
  };
}

export function normalizeUserRole(role: string | null | undefined): UserRole | null {
  if (!role) return null;

  const map: Record<string, UserRole> = {
    real_estate_developer: "real_estate_developer",
    developer: "real_estate_developer",
    investor: "investor",
    banker_financial_institution: "banker_financial_institution",
    proptech_technology: "proptech_technology",
    tech: "proptech_technology",
    broker_consultant: "broker_consultant",
    broker: "broker_consultant",
    architect_designer: "architect_designer",
    architect: "architect_designer",
    academia: "academia",
  };

  return map[role] ?? null;
}

function serializeUserRole(role: UserRole | null | undefined): BackendUserRole | null {
  if (!role) return null;

  const map: Record<UserRole, BackendUserRole> = {
    real_estate_developer: "developer",
    investor: "investor",
    banker_financial_institution: "investor",
    proptech_technology: "tech",
    broker_consultant: "broker",
    architect_designer: "architect",
    academia: "tech",
  };

  return map[role];
}

async function fetchProfile(userId: string, token: string): Promise<Profile | null> {
  const res = await fetchWithTimeout(`${DB_URL}/profiles?id=eq.${userId}&select=*`, {
    headers: dbHeaders(token),
  });
  if (!res.ok) return null;
  const rows = await res.json();
  const profile = rows[0] ?? null;
  if (!profile) return null;

  return {
    ...profile,
    role: profileCategory(profile),
  };
}

/**
 * The exact category a member picked. profiles.role only stores five coarse
 * values (Banker is saved as investor, Academia as tech), so the precise
 * choice lives in profiles.category; older rows fall back to role.
 */
export function profileCategory(row: { category?: string | null; role?: string | null } | null | undefined): UserRole | null {
  return normalizeUserRole(row?.category) ?? normalizeUserRole(row?.role);
}

async function fetchMembership(userId: string, token: string): Promise<Membership | null> {
  const res = await fetchWithTimeout(
    `${DB_URL}/memberships?user_id=eq.${userId}&select=tier,status,expires_at&limit=1`,
    { headers: dbHeaders(token) }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return rows[0] ?? null;
}

// ─────────────────────────────────────────────────────────────
// Context
// ─────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,       setUser]       = useState<{ id: string; email: string } | null>(null);
  const [profile,    setProfile]    = useState<Profile | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [isLoading,  setIsLoading]  = useState(true);
  const [connectionSyncTick, setConnectionSyncTick] = useState(0);
  const [messageSyncTick, setMessageSyncTick] = useState(0);
  const [profileSyncTick, setProfileSyncTick] = useState(0);

  const userRef = useRef<{ id: string; email: string } | null>(null);
  const atRef = useRef<string | null>(null); // access token ref for sync access
  const rtRef = useRef<string | null>(null); // refresh token ref

  // ── Persist session ─────────────────────────────────────────

  const saveSession = async (session: StoredSession) => {
    userRef.current = session.user;
    atRef.current = session.access_token;
    rtRef.current = session.refresh_token;
    setUser(session.user);
    await storage.setItem(SESSION_KEY, JSON.stringify(session));
  };

  const clearSession = async () => {
    userRef.current = null;
    atRef.current = null;
    rtRef.current = null;
    setUser(null);
    setProfile(null);
    setMembership(null);
    await storage.removeItem(SESSION_KEY);
  };

  // ── Load user data (profile + membership) ───────────────────

  const loadUserData = async (userId: string, token: string) => {
    const [p, m] = await Promise.all([
      fetchProfile(userId, token),
      fetchMembership(userId, token),
    ]);
    if (p) setProfile(p);
    if (m) setMembership(m);
    else setMembership({ tier: "free", status: "active", expires_at: null });
  };

  // ── Restore session on app launch ───────────────────────────

  useEffect(() => {
    (async () => {
      try {
        const raw = await storage.getItem(SESSION_KEY);
        if (!raw) return;

        const session: StoredSession = JSON.parse(raw);

        // Always refresh token on launch to get a fresh one
        const refreshed = await supabaseRefresh(session.refresh_token);
        const token = refreshed?.access_token ?? session.access_token;
        const rt    = refreshed?.refresh_token ?? session.refresh_token;

        userRef.current = session.user;
        atRef.current = token;
        rtRef.current = rt;
        setUser(session.user);

        // Update stored session with fresh tokens
        await storage.setItem(SESSION_KEY, JSON.stringify({
          ...session,
          access_token: token,
          refresh_token: rt,
        }));

        await loadUserData(session.user.id, token);
      } catch (e) {
        console.warn("[AuthContext] Failed to restore session", e);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  // ── Keep connections and messages up to date ─────────────────
  // Live updates plus a slow backup check, both only while the app is on screen.

  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    const syncConnections = () => setConnectionSyncTick((prev) => prev + 1);
    const syncMessages = () => setMessageSyncTick((prev) => prev + 1);
    let stop: (() => void) | null = null;

    const start = () => {
      if (stop) return;
      const unsubscribe = subscribeToLiveUpdates(userId, {
        getToken: () => atRef.current,
        onConnectionChange: syncConnections,
        onMessageChange: syncMessages,
      });
      const intervalId = setInterval(() => {
        syncConnections();
        syncMessages();
      }, BACKUP_SYNC_MS);
      stop = () => {
        unsubscribe();
        clearInterval(intervalId);
        stop = null;
      };
    };

    if (AppState.currentState !== "background") start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        stop?.();
      } else if (state === "active" && !stop) {
        start();
        // Catch up on everything that changed while the app was away.
        syncConnections();
        syncMessages();
        setProfileSyncTick((prev) => prev + 1);
      }
    });

    return () => {
      subscription.remove();
      stop?.();
    };
  }, [user?.id]);

  // ── apiFetch — authenticated Supabase REST calls ─────────────

  const apiFetch = useCallback(async (path: string, options?: RequestInit): Promise<Response> => {
    const token = atRef.current;
    if (!token) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401 });
    }

    // Paths go to the database REST API; a full Supabase URL (e.g. Storage) is used as is.
    const url = path.startsWith(SUPABASE_URL) ? path : `${DB_URL}${path}`;
    const isRead = !options?.method || options.method === "GET";
    const send = (init: RequestInit) => (isRead ? fetchWithTimeout(url, init, READ_TIMEOUT_MS) : fetch(url, init));
    const makeReq = (tok: string) =>
      (logBackendPayload(url, options?.method ?? "GET", typeof options?.body === "string" ? options.body : undefined),
      send({
        ...options,
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${tok}`,
          Prefer: "return=representation",
          ...(options?.headers ?? {}),
        },
      }));

    let res = await makeReq(token);

    // Token expired — try one silent refresh
    if (res.status === 401 && rtRef.current) {
      const refreshed = await supabaseRefresh(rtRef.current);
      if (refreshed) {
        atRef.current = refreshed.access_token;
        rtRef.current = refreshed.refresh_token;
        res = await makeReq(refreshed.access_token);
      } else {
        await clearSession();
      }
    }

    return res;
  }, []);

  // ── Public auth actions ──────────────────────────────────────

  const signUp = async (email: string, password: string): Promise<{ error?: string }> => {
    try {
      const { res, data } = await supabaseSignUp(email, password);
      if (!res.ok) {
        const backendError = data.error_description ?? data.msg ?? "Sign up failed";
        return { error: /already|registered|exists/i.test(backendError)
          ? "An account is already registered with this email address. Please sign in instead."
          : backendError };
      }
      const session: StoredSession = {
        user: { id: data.user.id, email: data.user.email },
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      };
      await saveSession(session);
      return {};
    } catch (e) {
      return { error: e instanceof TimeoutError ? e.message : "Network error. Please check your connection." };
    }
  };

  const signIn = async (email: string, password: string): Promise<{ error?: string }> => {
    try {
      const { res, data } = await supabaseSignIn(email, password);
      if (!res.ok) {
        const backendError = data.error_description ?? data.msg ?? "Sign in failed";
        return { error: /invalid login credentials/i.test(backendError)
          ? "Invalid login credentials."
          : backendError };
      }
      const session: StoredSession = {
        user: { id: data.user.id, email: data.user.email },
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      };
      await saveSession(session);
      await loadUserData(data.user.id, data.access_token);
      return {};
    } catch (e) {
      // The error is shown on the sign-in screen, so do not stay half signed in.
      await clearSession();
      return { error: e instanceof TimeoutError ? e.message : "Network error. Please check your connection." };
    }
  };

  const signOut = async () => {
    await clearSession();
  };

  const deleteAccount = async (): Promise<{ error?: string }> => {
    const currentUser = userRef.current;
    const token = atRef.current;
    if (!currentUser || !token) return { error: "Not authenticated" };

    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        return {
          error: data.error ?? (res.status === 401
            ? "Your session is no longer valid. Please sign in again."
            : "Could not delete your account. Please try again."),
        };
      }

      await Promise.all([
        storage.removeItem(`proptech_notifications_seen_at_${currentUser.id}`),
        storage.removeItem(`proptech_notifications_connection_snapshot_${currentUser.id}`),
        storage.removeItem(`proptech_notifications_read_keys_${currentUser.id}`),
        storage.removeItem("proptech_pending_signup_v1"),
      ]);
      await clearSession();
      return {};
    } catch (error) {
      console.error("[AuthContext] deleteAccount failed:", error);
      return { error: "Network error. Please check your connection and try again." };
    }
  };

  // Writes a profile row. If the database hasn't been migrated yet and doesn't
  // know profiles.category, the write is retried without it so signup never breaks.
  const writeProfile = async (path: string, method: "POST" | "PATCH", payload: Record<string, unknown>) => {
    let res = await apiFetch(path, { method, body: JSON.stringify(payload) });
    let result = await res.json().catch(() => ({}));
    if (!res.ok && "category" in payload && /category/i.test(JSON.stringify(result))) {
      const { category: _ignored, ...rest } = payload;
      res = await apiFetch(path, { method, body: JSON.stringify(rest) });
      result = await res.json().catch(() => ({}));
    }
    return { res, result };
  };

  const createProfile = async (
    data: Omit<Profile, "id" | "is_verified" | "created_at">
  ): Promise<{ error?: string }> => {
    const currentUser = userRef.current;
    if (!currentUser || !atRef.current) return { error: "Not authenticated" };
    try {
      const payload = {
        id: currentUser.id,
        ...data,
        role: serializeUserRole(data.role),
        category: data.role ?? null,
        is_verified: false,
      };
      const { res, result } = await writeProfile("/profiles", "POST", payload);
      if (!res.ok) {
        return { error: result[0]?.message ?? result.message ?? "Failed to create profile" };
      }
      const created = Array.isArray(result) ? result[0] : result;
      setProfile({
        ...created,
        role: profileCategory(created) ?? data.role ?? null,
      });
      setMembership({ tier: "free", status: "active", expires_at: null });
      return {};
    } catch (e) {
      return { error: `Error: ${e}` };
    }
  };

  const updateProfile = async (data: Partial<Profile>): Promise<{ error?: string }> => {
    const currentUser = userRef.current;
    if (!currentUser || !atRef.current) return { error: "Not authenticated" };
    try {
      const payload = Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined)
      );
      if ("role" in payload) {
        payload.category = (payload.role as UserRole | null | undefined) ?? null;
        payload.role = serializeUserRole(payload.role as UserRole | null | undefined);
      }

      const { res, result } = await writeProfile(`/profiles?id=eq.${currentUser.id}`, "PATCH", payload);
      if (!res.ok) {
        console.error("[AuthContext] updateProfile failed:", result?.message ?? res.status);
        return { error: result[0]?.message ?? result.message ?? "Update failed" };
      }

      const updated = Array.isArray(result) ? result[0] : result;

      // Use PATCH response directly — no extra fetchProfile which causes
      // unnecessary re-renders and avatar flicker
      setProfile(prev => ({
        ...(prev ?? {}),
        ...updated,
        role: profileCategory(updated) ?? data.role ?? prev?.role ?? null,
      } as Profile));

      return {};
    } catch (e) {
      console.error("[AuthContext] updateProfile exception:", e);
      return { error: `Error: ${e}` };
    }
  };

  const refreshProfile = async () => {
    const currentUser = userRef.current;
    if (!currentUser || !atRef.current) return;
    await loadUserData(currentUser.id, atRef.current);
  };

  const notifyConnectionChanged = useCallback(() => {
    setConnectionSyncTick((prev) => prev + 1);
  }, []);

  const notifyMessageChanged = useCallback(() => {
    setMessageSyncTick((prev) => prev + 1);
  }, []);

  return (
    <AuthContext.Provider value={{
      user, profile, membership,
      isLoading, isAuthenticated: !!user, connectionSyncTick, messageSyncTick, profileSyncTick,
      signUp, signIn, signOut, deleteAccount,
      createProfile, updateProfile, refreshProfile,
      notifyConnectionChanged, notifyMessageChanged,
      apiFetch,
      getAccessToken: () => atRef.current,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
