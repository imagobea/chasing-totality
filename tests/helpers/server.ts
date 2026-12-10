import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";

const DATA_DIR = new URL("../../data/", import.meta.url);

// Point queries a route must answer 422, each with its label
export const INVALID_POINT_QUERIES = [
  ["no lon", "lat=10"],
  ["no lat", "lon=10"],
  ["a word", "lat=north&lon=10"],
  ["an empty lat", "lat=&lon=10"],
  ["a lat past 90", "lat=90.1&lon=10"],
  ["a lat past -90", "lat=-90.1&lon=10"],
  ["a lon past 180", "lat=10&lon=180.1"],
  ["a lon past -180", "lat=10&lon=-180.1"],
  ["Infinity", "lat=Infinity&lon=10"],
  ["-Infinity", "lat=10&lon=-Infinity"],
  ["a number too big for a double", "lat=1e400&lon=10"],
  ["NaN", "lat=NaN&lon=10"],
  ["two lats", "lat=1&lat=2&lon=10"],
] as const;

// Point queries at the ends of the valid range, each with its label
export const EDGE_POINT_QUERIES = [
  ["the poles and antimeridian", "lat=90&lon=-180"],
  ["the other pole and side", "lat=-90&lon=180"],
] as const;

// A temp dir holding the given files, by name with their contents, and dirs; it is removed when
// the test ends, even if it fails
export async function tempDir(files: Record<string, string> = {}, dirs: string[] = []) {
  const dir = await mkdtemp(join(tmpdir(), "data-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await Promise.all([
    ...Object.entries(files).map(([name, contents]) => writeFile(join(dir, name), contents)),
    ...dirs.map((name) => mkdir(join(dir, name))),
  ]);
  return dir;
}

// A temp copy of the committed data folder without the named file or folder, removed when the
// test ends
export async function dataDirWithout(name: string) {
  const dir = await tempDir();
  await cp(DATA_DIR, dir, { recursive: true });
  await rm(join(dir, name), { recursive: true });
  return dir;
}
