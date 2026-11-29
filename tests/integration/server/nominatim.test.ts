import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNominatim } from "../../../src/server/nominatim.js";
import { hangingFetch, jsonResponse, stallingBodyFetch, stubFetch } from "../../helpers/fetch.js";

const PLACE = { name: "Sanlúcar de Barrameda", address: { country: "Spain" } };
// Short waits, so the fake clock moves little
const OPTIONS = { timeoutMs: 300, intervalMs: 100 };

// The query the nth fetch asked with
function query(n: number) {
  return (vi.mocked(fetch).mock.calls[n][0] as URL).searchParams;
}

describe("createNominatim", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    stubFetch(() => jsonResponse(PLACE));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits the interval between upstream requests", async () => {
    const reverse = createNominatim(OPTIONS);

    void reverse(1, 1);
    const second = reverse(2, 2);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(99);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await expect(second).resolves.toEqual(PLACE);
  });

  it("fails with 504, without asking, when its turn comes after the timeout", async () => {
    const reverse = createNominatim({ timeoutMs: 100, intervalMs: 1000 });

    void reverse(1, 1);
    const queued = reverse(2, 2);

    await expect(queued).rejects.toMatchObject({ statusCode: 504 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks for the rounded point at town level, in English, with its client name", async () => {
    await createNominatim(OPTIONS)(36.77849, -6.35151);

    expect(Object.fromEntries(query(0))).toEqual({
      "format": "jsonv2",
      "lat": "36.778",
      "lon": "-6.352",
      "zoom": "12",
      "addressdetails": "1",
      "accept-language": "en",
    });
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(init?.headers).toEqual({ "User-Agent": "chasing-totality-api" });
  });

  it("fails with 504 when Nominatim takes longer than the time left", async () => {
    vi.mocked(fetch).mockImplementation(hangingFetch);
    const answer = createNominatim(OPTIONS)(1, 1);
    const rejected = expect(answer).rejects.toMatchObject({ statusCode: 504 });

    await vi.advanceTimersByTimeAsync(300);
    await rejected;
  });

  it("fails with 504 when the body takes longer than the time left", async () => {
    vi.mocked(fetch).mockImplementation(stallingBodyFetch);
    const answer = createNominatim(OPTIONS)(1, 1);
    const rejected = expect(answer).rejects.toMatchObject({ statusCode: 504 });

    await vi.advanceTimersByTimeAsync(300);
    await rejected;
  });

  it("counts the wait for its turn towards the timeout", async () => {
    vi.mocked(fetch).mockImplementation(hangingFetch);
    const reverse = createNominatim(OPTIONS);
    // Only takes the first turn, so the second lookup waits for its own
    void reverse(1, 1);
    const queued = reverse(2, 2);
    let settled = false;
    queued.catch(() => (settled = true));

    await vi.advanceTimersByTimeAsync(299);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(queued).rejects.toMatchObject({ statusCode: 504 });
  });

  it("fails with 502 when Nominatim can't be reached", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("fetch failed"));
    await expect(createNominatim(OPTIONS)(1, 1)).rejects.toMatchObject({ statusCode: 502 });
  });

  it.each([429, 500, 503])("fails with 502 when Nominatim answers %i", async (status) => {
    vi.mocked(fetch).mockImplementation(() => jsonResponse({}, status));
    await expect(createNominatim(OPTIONS)(1, 1)).rejects.toMatchObject({ statusCode: 502 });
  });

  it("lets go of the body of an error answer", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    vi.mocked(fetch).mockResolvedValue(new Response(body, { status: 500 }));

    await expect(createNominatim(OPTIONS)(1, 1)).rejects.toMatchObject({ statusCode: 502 });
    expect(cancel).toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON", () => Promise.resolve(new Response("<html>"))],
    ["an array", () => jsonResponse([])],
    ["null", () => jsonResponse(null)],
  ])("fails with 502 when Nominatim sends %s", async (_label, response) => {
    vi.mocked(fetch).mockImplementation(response);
    await expect(createNominatim(OPTIONS)(1, 1)).rejects.toMatchObject({ statusCode: 502 });
  });

  it("answers null when there's no place there, e.g. at sea", async () => {
    vi.mocked(fetch).mockImplementation(() => jsonResponse({ error: "Unable to geocode" }));
    await expect(createNominatim(OPTIONS)(36.5, -8.5)).resolves.toBeNull();
  });

  it("asks once for points that round the same, at sea too", async () => {
    vi.mocked(fetch).mockImplementation(() => jsonResponse({ error: "Unable to geocode" }));
    const reverse = createNominatim(OPTIONS);

    await reverse(36.7781, -6.3521);
    await reverse(36.7779, -6.3519);

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("shares one request between lookups of the same point in flight", async () => {
    const reverse = createNominatim(OPTIONS);
    const answers = await Promise.all([reverse(1, 1), reverse(1, 1)]);
    expect(answers).toEqual([PLACE, PLACE]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks again after a failed lookup", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("fetch failed"));
    const reverse = createNominatim(OPTIONS);

    await expect(reverse(1, 1)).rejects.toMatchObject({ statusCode: 502 });
    const retry = reverse(1, 1);
    await vi.advanceTimersByTimeAsync(100);

    await expect(retry).resolves.toEqual(PLACE);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps a newer answer for the point when an older lookup of it fails", async () => {
    let failFirst!: (error: Error) => void;
    vi.mocked(fetch)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => (failFirst = reject)))
      .mockImplementation(() => jsonResponse(PLACE));
    const reverse = createNominatim({ ...OPTIONS, intervalMs: 0, cacheSize: 1 });

    const first = reverse(1, 1);
    const rejected = expect(first).rejects.toMatchObject({ statusCode: 502 });
    await vi.advanceTimersByTimeAsync(0);
    await reverse(2, 2); // drops 1,1 while it's in flight
    await reverse(1, 1); // drops 2,2 and keeps the newer 1,1
    failFirst(new TypeError("fetch failed"));
    await rejected;

    await reverse(1, 1);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("drops the least recently used lookup when full", async () => {
    const reverse = createNominatim({ ...OPTIONS, intervalMs: 0, cacheSize: 2 });

    await reverse(1, 1);
    await reverse(2, 2);
    await reverse(1, 1); // now the most recently used
    await reverse(3, 3); // drops 2,2
    await reverse(1, 1);
    expect(fetch).toHaveBeenCalledTimes(3);

    await reverse(2, 2);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(query(3).get("lat")).toBe("2.000");
  });
});
