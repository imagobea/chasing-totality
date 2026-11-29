import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../../../src/server/app.js";
import { hangingFetch, jsonResponse, stubFetch } from "../../../helpers/fetch.js";

const SOURCE = {
  name: "© OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  licence: "ODbL",
};

// No wait between requests and a short timeout, so tests stay quick; each test asks about its own
// point, so the cache doesn't carry answers between them
const app = buildApp({ nominatim: { intervalMs: 0, timeoutMs: 50 } });
beforeAll(() => app.ready());
afterAll(() => app.close());

describe("GET /place", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["no lon", "lat=10"],
    ["no lat", "lon=10"],
    ["a word", "lat=north&lon=10"],
    ["an empty lat", "lat=&lon=10"],
    ["a lat past 90", "lat=90.1&lon=10"],
    ["a lat past -90", "lat=-90.1&lon=10"],
    ["a lon past 180", "lat=10&lon=180.1"],
    ["a lon past -180", "lat=10&lon=-180.1"],
    ["Infinity", "lat=Infinity&lon=10"],
    ["-Infinity", "lat=10&lon=-Infinity"],
    ["a number too big for a double", "lat=1e400&lon=10"],
    ["NaN", "lat=NaN&lon=10"],
    ["two lats", "lat=1&lat=2&lon=10"],
  ])("answers 422 for %s, without asking Nominatim", async (_label, query) => {
    stubFetch(() => jsonResponse({}));
    const res = await app.inject({ method: "GET", url: `/place?${query}` });
    expect(res.statusCode).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["the poles and antimeridian", "lat=90&lon=-180"],
    ["the other pole and side", "lat=-90&lon=180"],
  ])("accepts %s", async (_label, query) => {
    stubFetch(() => jsonResponse({ error: "Unable to geocode" }));
    const res = await app.inject({ method: "GET", url: `/place?${query}` });
    expect(res.statusCode).toBe(200);
  });

  it("answers the place Nominatim recorded for Sanlúcar de Barrameda, with its source", async () => {
    const fileUrl = new URL("../../../fixtures/nominatim-sanlucar.json", import.meta.url);
    const recorded: unknown = JSON.parse(await readFile(fileUrl, "utf8"));
    stubFetch(() => jsonResponse(recorded));

    const res = await app.inject({ method: "GET", url: "/place?lat=36.778&lon=-6.352" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ place: recorded, source: SOURCE });
  });

  it("answers a null place at sea, with its source", async () => {
    stubFetch(() => jsonResponse({ error: "Unable to geocode" }));
    const res = await app.inject({ method: "GET", url: "/place?lat=36.5&lon=-8.5" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ place: null, source: SOURCE });
  });

  it("answers 502 when Nominatim fails, without its details", async () => {
    stubFetch(() => jsonResponse({ error: "internal" }, 500));
    const res = await app.inject({ method: "GET", url: "/place?lat=1&lon=1" });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ statusCode: 502, error: "Bad Gateway", message: "Bad Gateway" });
  });

  it("answers 504 when Nominatim is too slow", async () => {
    stubFetch(hangingFetch);
    const res = await app.inject({ method: "GET", url: "/place?lat=2&lon=2" });
    expect(res.statusCode).toBe(504);
  });
});
