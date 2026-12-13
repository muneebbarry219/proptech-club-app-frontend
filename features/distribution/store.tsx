// ─────────────────────────────────────────────────────────────
// Distribution store: live data from Supabase for the signed-in user.
// The user's roles come from the database (dist_admins,
// dist_developer_members, dist_brokers), never from the device.
// ─────────────────────────────────────────────────────────────
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { SUPABASE_URL } from "../../constants/supabase";
import { useAuth } from "../../context/AuthContext";
import { createApi, loadState, type DistApi, type Me } from "./remote";
import { EMPTY_STATE, type Actor, type DistributionState, type RunResult } from "./types";
import { handled } from "./ui";

const REFRESH_MS = 60_000;

interface DistributionContextValue {
  state: DistributionState;
  me: Me | null;
  /** True once the first load finished (successfully or not). */
  ready: boolean;
  signedIn: boolean;
  /** Error of the last load, if it failed. */
  error: string | null;
  busy: boolean;
  refresh: () => Promise<void>;
  /** Runs one server action, then reloads. Only one action runs at a time. */
  run: <T>(action: (api: DistApi) => Promise<T>) => Promise<RunResult<T>>;
  /** run() plus the standard success / error alert. Resolves true on success. */
  act: <T>(action: (api: DistApi) => Promise<T>, successTitle?: string, successMessage?: string) => Promise<boolean>;
  /** Switch dashboard; ignored unless the user really has that role. */
  setActor: (actor: Actor | null) => void;
}

const DistributionContext = createContext<DistributionContextValue | null>(null);

function allowed(me: Me | null, actor: Actor | null): boolean {
  if (!me || !actor) return false;
  if (actor.role === "admin") return me.isAdmin;
  if (actor.role === "developer") return me.isAdmin || me.developerIds.includes(actor.developerId);
  return me.brokerId === actor.brokerId;
}

function defaultActor(me: Me): Actor | null {
  if (me.isAdmin) return { role: "admin" };
  if (me.developerIds.length) return { role: "developer", developerId: me.developerIds[0] };
  if (me.brokerId) return { role: "broker", brokerId: me.brokerId };
  return null;
}

export function DistributionProvider({ children }: { children: ReactNode }) {
  const { user, apiFetch, isLoading } = useAuth();
  const userId = user?.id ?? null;

  const [data, setData] = useState<DistributionState>(EMPTY_STATE);
  const [me, setMe] = useState<Me | null>(null);
  const [actor, setActorState] = useState<Actor | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const state = useMemo<DistributionState>(() => ({ ...data, actor }), [data, actor]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const meRef = useRef(me);
  meRef.current = me;
  const inFlight = useRef(false);
  const loadSeq = useRef(0);

  const api = useMemo(
    () => createApi(apiFetch, () => stateRef.current, () => meRef.current, `${SUPABASE_URL}/storage/v1`),
    [apiFetch],
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    const seq = ++loadSeq.current;
    try {
      const result = await loadState(apiFetch, userId);
      if (seq !== loadSeq.current) return; // a newer load started meanwhile
      meRef.current = result.me;
      setMe(result.me);
      setData({ ...result.data, actor: null });
      setActorState((current) => (allowed(result.me, current) ? current : defaultActor(result.me)));
      setError(null);
    } catch (e) {
      if (seq === loadSeq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === loadSeq.current) setReady(true);
    }
  }, [apiFetch, userId]);

  // Load on sign-in; clear everything on sign-out or user change.
  useEffect(() => {
    setData(EMPTY_STATE);
    setMe(null);
    setActorState(null);
    setError(null);
    setReady(false);
    if (userId) void refresh();
    else if (!isLoading) setReady(true);
  }, [userId, isLoading, refresh]);

  // Keep availability current: every minute and whenever the app comes back to the foreground.
  useEffect(() => {
    if (!userId) return;
    const id = setInterval(() => {
      if (!inFlight.current && AppState.currentState !== "background") void refresh();
    }, REFRESH_MS);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && !inFlight.current) void refresh();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [userId, refresh]);

  const run = useCallback(async <T,>(action: (api: DistApi) => Promise<T>): Promise<RunResult<T>> => {
    if (!userId) return { ok: false, error: "Please sign in first." };
    if (inFlight.current) return { ok: false, error: "Please wait, the previous action is still being saved." };
    inFlight.current = true;
    setBusy(true);
    try {
      const value = await action(api);
      await refresh();
      return { ok: true, value };
    } catch (e) {
      void refresh();
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [api, refresh, userId]);

  const act = useCallback(async <T,>(action: (api: DistApi) => Promise<T>, successTitle?: string, successMessage?: string) =>
    handled(await run(action), successTitle, successMessage), [run]);

  const setActor = useCallback((next: Actor | null) => {
    if (next === null || allowed(meRef.current, next)) setActorState(next);
  }, []);

  const value = useMemo<DistributionContextValue>(
    () => ({ state, me, ready, signedIn: !!userId, error, busy, refresh, run, act, setActor }),
    [state, me, ready, userId, error, busy, refresh, run, act, setActor],
  );

  return <DistributionContext.Provider value={value}>{children}</DistributionContext.Provider>;
}

export function useDistribution() {
  const ctx = useContext(DistributionContext);
  if (!ctx) throw new Error("useDistribution must be used inside DistributionProvider");
  return ctx;
}
