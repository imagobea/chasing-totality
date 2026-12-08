// Route for the place at a point, looked up live in Nominatim

import type { FastifyPluginAsync } from "fastify";
import { createNominatim, type NominatimOptions } from "../nominatim.js";
import { checkFinitePoint, POINT_QUERY } from "../point.js";

type PlaceOptions = { nominatim?: Partial<NominatimOptions> };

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
      checkFinitePoint(lat, lon);
      return { place: await reverse(lat, lon), source: SOURCE };
    },
  );
};
