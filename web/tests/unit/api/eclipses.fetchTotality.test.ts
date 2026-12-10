import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTotality, type TotalityAnswer } from "../../../src/api/eclipses.js";

// The signal the caller cancels the request with
const SIGNAL = new AbortController().signal;

const ANSWER: TotalityAnswer = {
  totality: {
    start: "2027-08-02T08:47:15.000Z",
    end: "2027-08-02T08:48:35.000Z",
    durationSeconds: 79.9,
    longestSeconds: 383.2,
    shareOfLongest: 0.209,
    sunAltitude: 38.4,
  },
};

describe("fetchTotality", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fails when the API answers with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 404 })),
    );
    await expect(fetchTotality("2027-08-03", { lng: -5.32, lat: 36.74 }, SIGNAL)).rejects.toThrow(
      "404",
    );
  });

  it("asks the API for the eclipse at the point, latitude first, and reads its totality", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ANSWER })),
    );
    expect(await fetchTotality("2027-08-02", { lng: -5.32, lat: 36.74 }, SIGNAL)).toEqual(ANSWER);
    expect(fetch).toHaveBeenCalledWith("/api/eclipses/2027-08-02/totality?lat=36.74&lon=-5.32", {
      signal: SIGNAL,
    });
  });
});
