import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPlace } from "../../../src/api/place.js";

// The signal the caller cancels the request with
const SIGNAL = new AbortController().signal;

const ANSWER = {
  place: { name: "Sanlúcar de Barrameda", address: { country: "Spain" } },
  source: {
    name: "© OpenStreetMap contributors",
    url: "https://osm.org/copyright",
    licence: "ODbL",
  },
};

describe("fetchPlace", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fails when the API answers with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 502 })),
    );
    await expect(fetchPlace({ lng: -6.35, lat: 36.78 }, SIGNAL)).rejects.toThrow("502");
  });

  it("asks the API for the point, latitude first, and reads its place", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ANSWER })),
    );
    expect(await fetchPlace({ lng: -6.35, lat: 36.78 }, SIGNAL)).toEqual(ANSWER);
    expect(fetch).toHaveBeenCalledWith("/api/place?lat=36.78&lon=-6.35", { signal: SIGNAL });
  });
});
