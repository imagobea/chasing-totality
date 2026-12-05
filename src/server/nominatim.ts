// Reverse geocoding through Nominatim, within its usage policy: one request a second, a named
// client and answers cached

// What Nominatim gives for a point, passed on as is
export type NominatimPlace = Record<string, unknown>;

export type NominatimOptions = {
  baseUrl: string;
  userAgent: string;
  // Time a lookup may take, waiting for its turn included
  timeoutMs: number;
  // Gap between upstream requests
  intervalMs: number;
  // Lookups kept, the least recently used dropped first
  cacheSize: number;
};

// Town or borough level, see https://nominatim.org/release-docs/latest/api/Reverse/
const ZOOM = 12;
// About 100 m, the precision cached and asked for
const DECIMALS = 3;

const NOMINATIM_DEFAULTS: NominatimOptions = {
  baseUrl: "https://nominatim.openstreetmap.org",
  userAgent: "chasing-totality-api",
  timeoutMs: 3000,
  intervalMs: 1000,
  cacheSize: 1000,
};

// An upstream failure, as the status the API answers with: 502 for an error, 504 for a timeout
export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly statusCode: 502 | 504,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

// Resolves after ms, with a timer tests can fake
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// A Map that keeps at most size entries, dropping the least recently used. A Map iterates in
// insertion order, so re-inserting a key on use moves it to the end and the first key is the oldest.
class LruCache<V> {
  readonly #entries = new Map<string, V>();

  constructor(readonly size: number) {}

  // The value for key, now the most recently used
  get(key: string) {
    const value = this.#entries.get(key);
    if (value === undefined) return undefined;

    this.#entries.delete(key);
    this.#entries.set(key, value);
    return value;
  }

  // Stores value for key, dropping the least recently used entry when full
  set(key: string, value: V) {
    this.#entries.set(key, value);
    if (this.#entries.size > this.size) this.#entries.delete(this.#entries.keys().next().value!);
  }

  // Forgets key, but only while it still holds value, so a newer value for it stays
  delete(key: string, value: V) {
    if (this.#entries.get(key) === value) this.#entries.delete(key);
  }
}

// One turn every intervalMs. Each call books the next free turn and waits for it, unless that turn
// comes at or after its deadline: then it books nothing and answers false.
function createThrottle(intervalMs: number) {
  // When the latest booked turn was or will be
  let lastTurn = -Infinity;

  return async function waitTurn(deadline: number) {
    const now = Date.now();
    const turn = Math.max(now, lastTurn + intervalMs);
    if (turn >= deadline) return false;

    lastTurn = turn;
    if (turn > now) await sleep(turn - now);
    return true;
  };
}

// Fetches url's JSON, the body included within ms, with a timer tests can fake
async function fetchJson(url: URL, init: RequestInit, ms: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);

  // The headers: a timeout or a network failure fails here, before there's a body to read
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    if (controller.signal.aborted) throw new UpstreamError("Nominatim timed out", 504);
    throw new UpstreamError("Nominatim unreachable", 502, { cause: error });
  }

  // The body, still within the timeout: an error status, a timeout or invalid JSON fails here
  try {
    if (!response.ok) {
      // Frees the connection, since the body won't be read
      await response.body?.cancel();
      throw new UpstreamError(`Nominatim answered ${response.status}`, 502);
    }

    return await response.json();
  } catch (error) {
    // The error status, already mapped
    if (error instanceof UpstreamError) throw error;

    if (controller.signal.aborted) throw new UpstreamError("Nominatim timed out", 504);
    throw new UpstreamError("Nominatim sent invalid JSON", 502, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

// A reverse geocoder: answers come from the cache, or from Nominatim one request a turn
export function createNominatim(options: Partial<NominatimOptions> = {}) {
  const { baseUrl, userAgent, timeoutMs, intervalMs, cacheSize } = {
    ...NOMINATIM_DEFAULTS,
    ...options,
  };
  // Pending lookups are cached too, so lookups of a point in flight share one request
  const cache = new LruCache<Promise<NominatimPlace | null>>(cacheSize);
  const waitTurn = createThrottle(intervalMs);

  // Asks Nominatim for the place at a rounded point, within the timeout
  async function lookup(lat: string, lon: string) {
    const deadline = Date.now() + timeoutMs;
    if (!(await waitTurn(deadline))) {
      throw new UpstreamError("Nominatim busy, lookup timed out", 504);
    }

    const url = new URL("/reverse", baseUrl);
    url.search = new URLSearchParams({
      "format": "jsonv2",
      lat,
      lon,
      "zoom": String(ZOOM),
      "addressdetails": "1",
      "accept-language": "en",
    }).toString();

    const init = { headers: { "User-Agent": userAgent } };
    const body = await fetchJson(url, init, deadline - Date.now());
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new UpstreamError("Nominatim sent an unexpected answer", 502);
    }

    // Nominatim answers 200 with an error when there's no place there, e.g. at sea
    return "error" in body ? null : (body as NominatimPlace);
  }

  // The place at a point, null when there's none
  return function reverse(lat: number, lon: number) {
    const [roundedLat, roundedLon] = [lat.toFixed(DECIMALS), lon.toFixed(DECIMALS)];
    const key = `${roundedLat},${roundedLon}`;

    const cached = cache.get(key);
    if (cached) return cached;

    const answer = lookup(roundedLat, roundedLon);
    cache.set(key, answer);
    // A failed lookup isn't kept, so the next click asks again
    answer.catch(() => cache.delete(key, answer));

    return answer;
  };
}
