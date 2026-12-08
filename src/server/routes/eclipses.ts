// Routes for the eclipses we have data for: their isolines and longest totality, loaded at boot,
// and totality at a point, worked out by the engine on request

import type { FastifyPluginAsync } from "fastify";
import type { BesselianElements } from "../../engine/eclipse/besselian.js";
import { eclipses as elementsByDate } from "../../engine/eclipse/elements/index.js";
import { localCircumstances } from "../../engine/eclipse/localCircumstances.js";
import { checkFinitePoint, POINT_QUERY } from "../point.js";

// A real calendar date as YYYY-MM-DD
const DATE_PARAMS = {
  type: "object",
  properties: { date: { type: "string", format: "date" } },
} as const;

// Hours UT counted from the eclipse date's midnight as an ISO time, to the second, so hours past 24
// fall on the next day
function utcTime(date: string, hours: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + Math.round(hours * 3600) * 1000).toISOString();
}

// When totality starts and ends at the point, at sea level, how long it lasts to 0.1 s as NASA
// gives it, its share of the eclipse's longest, and the Sun's altitude at mid-eclipse to 0.1°;
// null outside the path
function totalityAt(
  date: string,
  elements: BesselianElements,
  longestSeconds: number,
  lat: number,
  lon: number,
) {
  const { type, c2, c3, durationSeconds, sunAltitude } = localCircumstances(elements, {
    latitude: lat,
    longitude: lon,
    altitudeMeters: 0,
  });
  if (type !== "total" || c2 === undefined || c3 === undefined) return null;
  return {
    start: utcTime(date, c2),
    end: utcTime(date, c3),
    durationSeconds: Math.round(durationSeconds * 10) / 10,
    longestSeconds,
    // At most 1: the longest is NASA's, on its 2-minute rows, so a point between them could last a
    // fraction of a second longer
    shareOfLongest: Math.min(1, Math.round((durationSeconds / longestSeconds) * 1000) / 1000),
    sunAltitude: Math.round(sunAltitude * 10) / 10,
  };
}

export const eclipses: FastifyPluginAsync = async (app) => {
  // The eclipses that have data, each with the bbox around its path, in date order since they were
  // loaded that way
  app.get("/eclipses", async () => {
    return [...app.data.isolines].map(([date, { bbox }]) => ({ date, bbox }));
  });

  // The eclipse's isolines, the path of totality included, as generated
  app.get<{ Params: { date: string } }>(
    "/eclipses/:date/isolines",
    { schema: { params: DATE_PARAMS } },
    async (request, reply) => {
      const { date } = request.params;
      const isolines = app.data.isolines.get(date);
      if (!isolines) {
        // Fastify's default handler writes the error body
        throw Object.assign(new Error(`No isolines for ${date}`), { statusCode: 404 });
      }
      return reply.type("application/geo+json; charset=utf-8").send(isolines.bytes);
    },
  );

  // Totality at the point for the eclipse, null outside its path
  app.get<{ Params: { date: string }; Querystring: { lat: number; lon: number } }>(
    "/eclipses/:date/totality",
    { schema: { params: DATE_PARAMS, querystring: POINT_QUERY } },
    async (request) => {
      const { date } = request.params;
      const { lat, lon } = request.query;
      checkFinitePoint(lat, lon);
      const elements = elementsByDate[date];
      const longest = app.data.longestTotality.get(date);
      if (!elements || longest === undefined) {
        throw Object.assign(new Error(`No eclipse on ${date}`), { statusCode: 404 });
      }
      return { totality: totalityAt(date, elements, longest, lat, lon) };
    },
  );
};
