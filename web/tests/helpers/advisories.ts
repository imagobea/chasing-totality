// Advisories fixtures shaped like the API's, small enough to check by hand

import type { Advisories, Advisory, AdvisoryState } from "../../src/api/advisories.js";

// The UK's status for each state, the strictest one
const ALERTS: Record<AdvisoryState, Advisory["fcdo"]["alert_status"]> = {
  whole: ["avoid_all_travel_to_whole_country"],
  parts: ["avoid_all_travel_to_parts"],
  none: [],
};

// A place called name, with the given state and its UK page's fields
export function advisory(name: string, state: AdvisoryState): Advisory {
  const slug = name.toLowerCase().replaceAll(" ", "-");
  return {
    state,
    fcdo: {
      country: { name, slug },
      alert_status: ALERTS[state],
      public_updated_at: "2026-07-30T11:36:13+01:00",
      change_description: `Latest update for ${name}.`,
      url: `https://www.gov.uk/foreign-travel-advice/${slug}`,
    },
  };
}

// One square place per state, named Place 0, Place 1 …, side by side from 0, 0, with the snapshot's
// sources and date
export function advisories(...states: AdvisoryState[]): Advisories {
  return {
    type: "FeatureCollection",
    sources: [
      {
        fields: "fcdo",
        name: "UK FCDO travel advice",
        url: "https://www.gov.uk/foreign-travel-advice",
        licence: "Open Government Licence v3.0",
        licenceUrl: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
        attribution:
          "Contains public sector information licensed under the Open Government Licence v3.0.",
      },
      {
        fields: "naturalEarth",
        name: "Natural Earth",
        url: "https://www.naturalearthdata.com",
        licence: "Public domain",
      },
    ],
    retrieved: "2026-11-16",
    features: states.map((state, i) => ({
      type: "Feature",
      id: i,
      properties: advisory(`Place ${i}`, state),
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [i, 0],
            [i + 1, 0],
            [i + 1, 1],
            [i, 1],
            [i, 0],
          ],
        ],
      },
    })),
  };
}
