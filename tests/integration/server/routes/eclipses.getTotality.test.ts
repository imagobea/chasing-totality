import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseNasaPath, type LatLon } from "../../../../src/engine/eclipse/nasaPath.js";
import { buildApp } from "../../../../src/server/app.js";
import { acrossLimit } from "../../../helpers/geo.js";
import { EDGE_POINT_QUERIES, INVALID_POINT_QUERIES } from "../../../helpers/server.js";

type Totality = {
  start: string;
  end: string;
  durationSeconds: number;
  sunAltitude: number;
} | null;

// NASA's 2027 table, for points by its northern limit at 08:48 UT, in S Spain
const NASA_2027 = parseNasaPath(
  readFileSync(new URL("../../../../data/nasa-paths/2027-08-02.txt", import.meta.url), "utf8"),
);
const ROW_TIME = "08:48";
const LIMIT_TIME = Date.parse(`2027-08-02T${ROW_TIME}:00Z`);

// Shared by every test that reads the real data dir
const app = buildApp();
beforeAll(() => app.ready());
afterAll(() => app.close());

// The point `km` beyond the northern limit at ROW_TIME (negative: inside the path), square to it
function pastNorthernLimit(km: number): LatLon {
  const { rows } = NASA_2027;
  const i = rows.findIndex((row) => row.time === ROW_TIME);
  const [before, row, after] = [rows[i - 1], rows[i], rows[i + 1]];
  if (!before?.north || !row?.north || !after?.north) throw new Error(`No ${ROW_TIME} limit`);
  return acrossLimit(row.central, row.north, km, before.north, after.north);
}

async function totality(date: string, { lat, lon }: LatLon) {
  const res = await app.inject({
    method: "GET",
    url: `/eclipses/${date}/totality?lat=${lat}&lon=${lon}`,
  });
  expect(res.statusCode).toBe(200);
  return (res.json() as { totality: Totality }).totality;
}

describe("GET /eclipses/:date/totality", () => {
  it.each(INVALID_POINT_QUERIES)("answers 422 for %s", async (_label, query) => {
    const res = await app.inject({ method: "GET", url: `/eclipses/2027-08-02/totality?${query}` });
    expect(res.statusCode).toBe(422);
  });

  it.each(EDGE_POINT_QUERIES)("accepts %s", async (_label, query) => {
    const res = await app.inject({ method: "GET", url: `/eclipses/2027-08-02/totality?${query}` });
    expect(res.statusCode).toBe(200);
  });

  it.each(["2027-8-2", "not-a-date", "2027-02-30"])("answers 422 for the date %s", async (date) => {
    const res = await app.inject({ method: "GET", url: `/eclipses/${date}/totality?lat=1&lon=1` });
    expect(res.statusCode).toBe(422);
  });

  it("answers 404 for a valid date with no eclipse", async () => {
    // The day after 2027-08-02, which has one
    const res = await app.inject({
      method: "GET",
      url: "/eclipses/2027-08-03/totality?lat=1&lon=1",
    });
    expect(res.statusCode).toBe(404);
  });

  it("answers no totality outside the path, in London", async () => {
    expect(await totality("2027-08-02", { lat: 51.507, lon: -0.128 })).toBeNull();
  });

  it("answers for the date's eclipse: no totality in S Spain in 2026", async () => {
    expect(await totality("2026-08-12", pastNorthernLimit(-5))).toBeNull();
  });

  it("answers times on the eclipse's date to the second, the duration to 0.1 s and the Sun's altitude to 0.1°", async () => {
    const answer = await totality("2027-08-02", pastNorthernLimit(-5));
    if (!answer) throw new Error("No totality");
    const toTenth = (value: number) => Math.round(value * 10) / 10;
    expect(answer.start).toMatch(/^2027-08-02T\d\d:\d\d:\d\d\.000Z$/);
    expect(answer.end).toMatch(/^2027-08-02T\d\d:\d\d:\d\d\.000Z$/);
    expect(answer.durationSeconds).toBe(toTenth(answer.durationSeconds));
    expect(answer.sunAltitude).toBe(toTenth(answer.sunAltitude));
  });

  // Smoke test on NASA's 2027 table: at the limit, totality lasts an instant at the row's time
  it("answers a short totality around 08:48 UT 5 km inside NASA's northern limit in S Spain", async () => {
    const answer = await totality("2027-08-02", pastNorthernLimit(-5));
    if (!answer) throw new Error("No totality");
    const [start, end] = [Date.parse(answer.start), Date.parse(answer.end)];
    expect(start).toBeLessThan(LIMIT_TIME);
    expect(end).toBeGreaterThan(LIMIT_TIME);
    // Seconds on the central line at 08:48, where totality lasts longest across the path
    expect(answer.durationSeconds).toBeGreaterThan(0);
    expect(answer.durationSeconds).toBeLessThan(293.8);
    expect(Math.abs((end - start) / 1000 - answer.durationSeconds)).toBeLessThanOrEqual(1);
  });

  // NASA gives the Sun's altitude on the central line in whole degrees: 39° at 08:48
  it("answers the Sun's altitude on NASA's central line at 08:48 UT within 1° of its 39°", async () => {
    const central = NASA_2027.rows.find((row) => row.time === ROW_TIME)?.central;
    if (!central) throw new Error(`No ${ROW_TIME} row`);
    const answer = await totality("2027-08-02", central);
    expect(Math.abs((answer?.sunAltitude ?? 0) - 39)).toBeLessThanOrEqual(1);
  });

  it("answers no totality 5 km outside NASA's northern limit in S Spain", async () => {
    expect(await totality("2027-08-02", pastNorthernLimit(5))).toBeNull();
  });
});
