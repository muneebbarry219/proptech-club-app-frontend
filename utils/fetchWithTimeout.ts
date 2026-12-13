export class TimeoutError extends Error {
  constructor() {
    super("The server is not responding. Please try again in a few minutes.");
    this.name = "TimeoutError";
  }
}

/** fetch() that gives up after `ms` with a TimeoutError instead of waiting forever. */
export async function fetchWithTimeout(url: string, options: RequestInit = {}, ms = 20_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) throw new TimeoutError();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
