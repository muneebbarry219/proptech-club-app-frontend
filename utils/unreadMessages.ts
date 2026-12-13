import { sharedLoad } from "./sharedLoad";

export type UnreadMessage = { id: string; sender_id?: string | null; created_at?: string | null };

/** The user's unread messages, newest first. Shared by the header bell and the bottom tab badge. */
export function loadUnreadMessages(
  apiFetch: (path: string) => Promise<Response>, userId: string, syncTick: number,
): Promise<UnreadMessage[]> {
  return sharedLoad(`unread:${userId}:${syncTick}`, 15_000, async () => {
    const res = await apiFetch(
      `/direct_messages?receiver_id=eq.${userId}&is_read=eq.false&select=id,sender_id,created_at&order=created_at.desc`
    );
    if (!res.ok) throw new Error(`Unread messages: ${res.status}`);
    return res.json();
  });
}
