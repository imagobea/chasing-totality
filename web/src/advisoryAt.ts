// Which travel advisory a point on the map falls under, found in the shapes the map draws

import type { MultiPolygon, Polygon, Position } from "geojson";
import type { Advisories, Advisory } from "./api/advisories.js";
import type { Coordinates } from "./utils.js";

// A ring's corner; GeoJSON allows an altitude too, which the snapshot doesn't have
type Corner = [lng: number, lat: number];

// Whether the point is inside the ring: a line due east from it crosses the ring's edges an odd
// number of times
function inRing(ring: Position[], { lng, lat }: Coordinates) {
  let inside = false;

  // GeoJSON closes its rings, so each corner and the next make an edge
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1] as Corner;
    const [x2, y2] = ring[i] as Corner;
    // The edge spans the point's latitude and meets the line east of the point
    const crosses = y1 > lat !== y2 > lat && lng < x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1);
    if (crosses) inside = !inside;
  }

  return inside;
}

// Inside the polygon's outer ring and none of its holes
function inPolygon([outer, ...holes]: Position[][], point: Coordinates) {
  return inRing(outer!, point) && !holes.some((hole) => inRing(hole, point));
}

// Inside any of the shape's polygons
function inShape(shape: Polygon | MultiPolygon, point: Coordinates) {
  const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  return polygons.some((polygon) => inPolygon(polygon, point));
}

// The advisory of the first place whose shape holds the point, or null at sea or in a place with no
// UK page. Good enough for most points, not exact on borders.
export function advisoryAt(advisories: Advisories, point: Coordinates): Advisory | null {
  return advisories.features.find(({ geometry }) => inShape(geometry, point))?.properties ?? null;
}
