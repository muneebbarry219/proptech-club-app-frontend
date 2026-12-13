const loads = new Map<string, { at: number; result: Promise<unknown> }>();

/**
 * Runs `load` once per `key` and reuses its result for `maxAgeMs`, so that several
 * mounted headers (one per open screen) do not each ask the server the same thing.
 * Failed loads are not kept.
 */
export function sharedLoad<T>(key: string, maxAgeMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const known = loads.get(key);
  if (known && now - known.at < maxAgeMs) return known.result as Promise<T>;

  for (const [oldKey, entry] of loads) {
    if (now - entry.at > 10 * 60_000) loads.delete(oldKey);
  }
  const entry = { at: now, result: load() as Promise<unknown> };
  loads.set(key, entry);
  entry.result.catch(() => {
    if (loads.get(key) === entry) loads.delete(key);
  });
  return entry.result as Promise<T>;
}
