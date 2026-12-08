// Loads and checks all data once, before the server listens.
// A DataError here makes ready()/listen() reject, so a broken file stops the boot.

import { join } from "node:path";
import fp from "fastify-plugin";
import {
  type AirportsSnapshot,
  type IsolinesFile,
  loadAdvisories,
  loadAirports,
  loadIsolines,
  loadLongestTotality,
} from "./dataHelpers.js";

type DataPluginOptions = {
  // The data folder: isolines/<date>.geojson and nasa-paths/<date>.txt, one per eclipse, and the
  // airports.geojson and advisories.geojson snapshots written by their scripts
  dataDir: string;
};

type Data = {
  isolines: Map<string, IsolinesFile>;
  // Each eclipse's longest totality in seconds, keyed by date like the isolines
  longestTotality: Map<string, number>;
  airports: AirportsSnapshot;
  advisories: Buffer;
};

declare module "fastify" {
  interface FastifyInstance {
    data: Data;
  }
}

// fp shares app.data with sibling plugins (the routes) instead of keeping it in this scope
export const dataPlugin = fp<DataPluginOptions>(async (app, { dataDir }) => {
  const [isolines, airports, advisories] = await Promise.all([
    loadIsolines(join(dataDir, "isolines")),
    loadAirports(join(dataDir, "airports.geojson")),
    loadAdvisories(join(dataDir, "advisories.geojson")),
  ]);
  // After the isolines, since it's read for each eclipse they hold
  const longestTotality = await loadLongestTotality(join(dataDir, "nasa-paths"), isolines.keys());
  app.decorate("data", { isolines, longestTotality, airports, advisories });
});
