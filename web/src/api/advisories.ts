// The advisories endpoint

import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { getJson } from "./getJson.js";

// Whether the UK advises against travel to the whole place, to parts of it, or neither
export type AdvisoryState = "whole" | "parts" | "none";

// The UK's advice for a place, to all of it or to parts of it; a place can have one of each
export type AlertStatus =
  | "avoid_all_travel_to_whole_country"
  | "avoid_all_but_essential_travel_to_whole_country"
  | "avoid_all_travel_to_parts"
  | "avoid_all_but_essential_travel_to_parts";

// One place, down to what the map and SpotPanel read; the snapshot also holds the shape's own
// fields
export type Advisory = {
  state: AdvisoryState;
  // The UK page's own fields, under their own names; no statuses when there's no advice
  fcdo: {
    country: { name: string; slug: string };
    alert_status: AlertStatus[];
    public_updated_at: string;
    change_description: string;
    url: string;
  };
};

// Where the advice or the shapes come from, labelled with the group of place fields it supplies. A
// source whose licence asks for a credit has its text and the licence's link.
export type AdvisorySource = {
  fields: string;
  name: string;
  url: string;
  licence: string;
  licenceUrl?: string;
  attribution?: string;
};

// Every place as GeoJSON, with its sources and the day they were retrieved, as YYYY-MM-DD
export type Advisories = FeatureCollection<Polygon | MultiPolygon, Advisory> & {
  sources: AdvisorySource[];
  retrieved: string;
};

// Every place worldwide, since the advice doesn't depend on the eclipse
export function fetchAdvisories(signal: AbortSignal): Promise<Advisories> {
  return getJson("/api/advisories", signal);
}
