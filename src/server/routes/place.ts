// Route for the place at a point, looked up live in Nominatim

import type { FastifyPluginAsync } from "fastify";
import { createNominatim, type NominatimOptions } from "../nominatim.js";

type PlaceOptions = { nominatim?: Partial<NominatimOptions> };

// A point on the globe, in degrees
const POINT_QUERY = {
  type: "object",
  required: ["lat", "lon"],
  properties: {
    lat: { type: "number", minimum: -90, maximum: 90 },
    lon: { type: "number", minimum: -180, maximum: 180 },
  },
} as const;

// The credit OpenStreetMap's licence asks for
const SOURCE = {
  name: "© OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  licence: "ODbL",
};

export const place: FastifyPluginAsync<PlaceOptions> = async (app, { nominatim }) => {
  const reverse = createNominatim(nominatim);

  // The place at the point as Nominatim gives it, null when there's none, with its source
  app.get<{ Querystring: { lat: number; lon: number } }>(
    "/place",
    { schema: { querystring: POINT_QUERY } },
    async (request) => {
      const { lat, lon } = request.query;
      // The schema lets Infinity through, its range checks included
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw Object.assign(new Error("lat and lon must be finite"), { statusCode: 422 });
      }
      return { place: await reverse(lat, lon), source: SOURCE };
    },
  );
};
