// A point on the globe as routes take it in their query, shared by every route that answers for one

// lat and lon in degrees, within range
export const POINT_QUERY = {
  type: "object",
  required: ["lat", "lon"],
  properties: {
    lat: { type: "number", minimum: -90, maximum: 90 },
    lon: { type: "number", minimum: -180, maximum: 180 },
  },
} as const;

// Answers 422 for a point the schema let through but isn't finite: it lets Infinity through, its
// range checks included
export function checkFinitePoint(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw Object.assign(new Error("lat and lon must be finite"), { statusCode: 422 });
  }
}
