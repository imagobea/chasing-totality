// The place endpoint

import type { Coordinates } from "../utils.js";
import { getJson } from "./getJson.js";

// A place as Nominatim gives it, down to what the panel reads; the API passes on every field
export type Place = {
  name?: string;
  address?: {
    country?: string;
    state?: string;
    province?: string;
    county?: string;
  };
};

// The place at a point, null when there's none (at sea, say), with where it comes from
export type PlaceAnswer = {
  place: Place | null;
  source: { name: string; url: string; licence: string };
};

// The place at the point, looked up live by the API
export function fetchPlace({ lng, lat }: Coordinates, signal: AbortSignal): Promise<PlaceAnswer> {
  const query = new URLSearchParams({ lat: String(lat), lon: String(lng) });
  return getJson(`/api/place?${query}`, signal);
}
