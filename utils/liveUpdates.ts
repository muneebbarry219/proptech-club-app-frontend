import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../constants/supabase";

const HEARTBEAT_MS = 25_000; // Supabase closes a connection that is silent for about a minute
const MAX_RETRY_MS = 60_000;
const SETTLE_MS = 400; // several changes at once (e.g. marking messages read) cause one reload

type Handlers = {
  /** The signed-in user's access token; row level security decides which changes they receive. */
  getToken: () => string | null;
  onConnectionChange: () => void;
  onMessageChange: () => void;
};

/**
 * Live updates for the user's connections and direct messages over one Supabase
 * Realtime socket. Stays alive with heartbeats and reconnects by itself; after a
 * reconnect both handlers run once, to catch up on anything missed.
 * Returns a function that closes it.
 */
export function subscribeToLiveUpdates(userId: string, { getToken, onConnectionChange, onMessageChange }: Handlers) {
  const wsUrl = `${SUPABASE_URL.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${SUPABASE_ANON_KEY}&vsn=1.0.0`;
  const channels = [
    { topic: `realtime:connections_watch:${userId}`, table: "connections", notify: settled(onConnectionChange) },
    { topic: `realtime:direct_messages_watch:${userId}`, table: "direct_messages", notify: settled(onMessageChange) },
  ];

  let ws: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let wasConnected = false;
  let closed = false;

  const connect = () => {
    const socket = new WebSocket(wsUrl);
    ws = socket;
    let ref = 0;
    let awaitingHeartbeat: string | null = null;
    let sentToken = getToken();
    const send = (topic: string, event: string, payload: unknown) => {
      ref += 1;
      socket.send(JSON.stringify({ topic, event, payload, ref: String(ref) }));
      return String(ref);
    };

    socket.onopen = () => {
      if (closed) return;
      sentToken = getToken();
      for (const { topic, table } of channels) {
        send(topic, "phx_join", {
          config: {
            broadcast: { self: false },
            presence: { key: "" },
            postgres_changes: [{ event: "*", schema: "public", table }],
          },
          access_token: sentToken ?? undefined,
        });
      }
      heartbeat = setInterval(() => {
        // The last heartbeat was never answered: the connection is dead.
        if (awaitingHeartbeat) return drop();
        awaitingHeartbeat = send("phoenix", "heartbeat", {});
        const token = getToken();
        if (token && token !== sentToken) {
          sentToken = token;
          for (const { topic } of channels) send(topic, "access_token", { access_token: token });
        }
      }, HEARTBEAT_MS);
      if (wasConnected) for (const { notify } of channels) notify();
      wasConnected = true;
    };

    socket.onmessage = (event) => {
      if (closed || ws !== socket) return;
      let message: any;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.topic === "phoenix") {
        if (message.ref === awaitingHeartbeat) {
          awaitingHeartbeat = null;
          // Only a connection that lasted counts as working. Resetting on join would retry
          // every second or two when one table joins and the other is refused.
          failures = 0;
        }
        return;
      }
      const channel = channels.find((c) => c.topic === message.topic);
      if (!channel) return;
      // The server ended the channel, e.g. because the access token expired.
      if (message.event === "phx_close" || message.event === "phx_error") return drop();
      if (message.event === "phx_reply" && message.payload?.status === "error") return drop();
      if (message.event !== "postgres_changes") return;

      const data = message.payload?.data ?? {};
      const row = data.record ?? data.old_record ?? {};
      const mine = [row.requester_id, row.sender_id, row.receiver_id].includes(userId);
      // A deleted row only carries its id, so a withdrawn connection request cannot be matched to a user.
      if (mine || (data.type === "DELETE" && channel.table === "connections")) channel.notify();
    };

    /** Closes this socket and tries again later, waiting longer after each failure. */
    const drop = () => {
      if (ws !== socket) return;
      ws = null;
      clearInterval(heartbeat);
      socket.close();
      if (closed) return;
      const wait = Math.min(MAX_RETRY_MS, 2_000 * 2 ** failures);
      failures += 1;
      // Random part: after an outage, all phones must not come back in the same moment.
      retry = setTimeout(connect, wait * (0.5 + Math.random() * 0.5));
    };
    socket.onerror = () => {};
    socket.onclose = drop;
  };

  connect();

  return () => {
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(retry);
    for (const { notify } of channels) notify.cancel();
    ws?.close();
    ws = null;
  };
}

/** Runs `fn` once shortly after the last of several calls. */
function settled(fn: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    clearTimeout(timer);
    timer = setTimeout(fn, SETTLE_MS);
  };
  run.cancel = () => clearTimeout(timer);
  return run;
}
