import { readFileSync } from "node:fs";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";
import { advisoryAt } from "../../src/advisoryAt.js";
import type { Advisories, Advisory, AdvisoryState } from "../../src/api/advisories.js";
import { advisories, advisory } from "../helpers/advisories.js";

const SNAPSHOT_FILE = new URL("../../../data/advisories.geojson", import.meta.url);

// A square ring from west, south to east, north, closed as GeoJSON closes rings
function square(west: number, south: number, east: number, north: number) {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

// The given places, each with its state and shape, in order
function placesWith(...places: [AdvisoryState, Polygon | MultiPolygon][]): Advisories {
  const features: Feature<Polygon | MultiPolygon, Advisory>[] = places.map(
    ([state, geometry], id) => ({
      type: "Feature",
      id,
      properties: advisory(`Place ${id}`, state),
      geometry,
    }),
  );
  return { ...advisories(), features };
}

describe("advisoryAt", () => {
  it("finds the place whose shape holds the point", () => {
    const places = advisories("whole", "parts", "none");
    expect(advisoryAt(places, { lng: 0.5, lat: 0.5 })).toMatchObject({ state: "whole" });
    expect(advisoryAt(places, { lng: 1.5, lat: 0.5 })).toMatchObject({ state: "parts" });
    expect(advisoryAt(places, { lng: 2.5, lat: 0.5 })).toMatchObject({ state: "none" });
  });

  it.each([
    ["north", { lng: 0.5, lat: 1.5 }],
    ["south", { lng: 0.5, lat: -0.5 }],
    ["east", { lng: 3.5, lat: 0.5 }],
    ["west", { lng: -0.5, lat: 0.5 }],
  ])("finds no place for a point %s of every shape, e.g. at sea", (_label, point) => {
    expect(advisoryAt(advisories("whole", "parts", "none"), point)).toBeNull();
  });

  it("finds no place for a point in a shape's hole", () => {
    const places = placesWith([
      "whole",
      { type: "Polygon", coordinates: [square(0, 0, 3, 3), square(1, 1, 2, 2)] },
    ]);
    expect(advisoryAt(places, { lng: 1.5, lat: 1.5 })).toBeNull();
    expect(advisoryAt(places, { lng: 0.5, lat: 1.5 })).toMatchObject({ state: "whole" });
  });

  it("finds the place in any of its shape's polygons, on either side of the antimeridian", () => {
    const places = placesWith([
      "parts",
      {
        type: "MultiPolygon",
        coordinates: [[square(170, -20, 180, -10)], [square(-180, -20, -170, -10)]],
      },
    ]);
    expect(advisoryAt(places, { lng: 179.5, lat: -15 })).toMatchObject({ state: "parts" });
    expect(advisoryAt(places, { lng: -179.5, lat: -15 })).toMatchObject({ state: "parts" });
    expect(advisoryAt(places, { lng: 0, lat: -15 })).toBeNull();
  });

  it("takes the first place when shapes overlap", () => {
    const places = placesWith(
      ["none", { type: "Polygon", coordinates: [square(0, 0, 2, 1)] }],
      ["whole", { type: "Polygon", coordinates: [square(1, 0, 3, 1)] }],
    );
    expect(advisoryAt(places, { lng: 1.5, lat: 0.5 })).toMatchObject({ state: "none" });
  });

  it.each([
    ["no advice in Jerez, Spain, on the 2027 path", { lng: -6.137, lat: 36.686 }, "Spain", "none"],
    ["Spain's page in Ceuta, not Morocco's", { lng: -5.316, lat: 35.889 }, "Spain", "none"],
    // A coastal town the 1:50m shapes left in the sea
    ["Spain's page in Tarifa, on the 2027 path", { lng: -5.607, lat: 36.014 }, "Spain", "none"],
    // The snapshot's Western Sahara is the strip east of the Berm; the west is in Morocco's shape
    [
      "advice for parts of Western Sahara, in Tifariti",
      { lng: -10.57, lat: 26.15 },
      "Western Sahara",
      "parts",
    ],
  ])("finds %s in the committed snapshot", (_label, point, country, state) => {
    const snapshot = JSON.parse(readFileSync(SNAPSHOT_FILE, "utf8")) as Advisories;
    expect(advisoryAt(snapshot, point)).toMatchObject({
      state,
      fcdo: { country: { name: country } },
    });
  });
});
