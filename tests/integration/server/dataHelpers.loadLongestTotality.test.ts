import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DataError, loadLongestTotality } from "../../../src/server/dataHelpers.js";
import { tempDir } from "../../helpers/server.js";

const DATA_DIR = fileURLToPath(new URL("../../../data/nasa-paths/", import.meta.url));

// A header with ΔT and two rows as NASA writes them, the longest second
const HEADER = "# ΔT = 71.7 s\n";
const ROWS = [
  " 08:26   30 43.3N 038 53.6W  30 02.1N 034 13.5W  30 29.3N 036 14.0W  1.063   8  74  213  03m24.6s",
  " 08:48   36 46.8N 005 19.2W  34 39.3N 004 45.0W  35 43.1N 005 00.6W  1.072  39  95  237  04m53.8s",
].join("\n");

// A temp nasa-paths folder holding a table for 2027-08-02 with the given text
async function folderWith(text: string) {
  const dir = await tempDir({ "2027-08-02.txt": text });
  return { dir, file: join(dir, "2027-08-02.txt") };
}

describe("loadLongestTotality", () => {
  it("throws a DataError naming the folder when it is missing", async () => {
    const dir = join(await tempDir(), "missing");
    const error = loadLongestTotality(dir, ["2027-08-02"]);
    await expect(error).rejects.toBeInstanceOf(DataError);
    await expect(error).rejects.toMatchObject({ file: dir, reason: "cannot list folder (ENOENT)" });
  });

  it("throws naming the table when an eclipse has none", async () => {
    const { dir } = await folderWith(HEADER + ROWS);
    await expect(loadLongestTotality(dir, ["2027-08-02", "2028-07-22"])).rejects.toMatchObject({
      file: join(dir, "2028-07-22.txt"),
      reason: "cannot read (ENOENT)",
    });
  });

  it("throws naming the table when it doesn't parse", async () => {
    const { dir, file } = await folderWith(ROWS);
    await expect(loadLongestTotality(dir, ["2027-08-02"])).rejects.toMatchObject({
      file,
      reason: expect.stringMatching(/^invalid NASA path table \(.*ΔT/),
    });
  });

  it("throws naming the table when it has no rows", async () => {
    const { dir, file } = await folderWith(HEADER);
    await expect(loadLongestTotality(dir, ["2027-08-02"])).rejects.toMatchObject({
      file,
      reason: "no rows in the NASA path table",
    });
  });

  it("keeps the longest duration on the table, keyed by date", async () => {
    const { dir } = await folderWith(HEADER + ROWS);
    expect(await loadLongestTotality(dir, ["2027-08-02"])).toEqual(
      new Map([["2027-08-02", 293.8]]),
    );
  });

  it("reads only the given eclipses' tables", async () => {
    const { dir } = await folderWith(HEADER + ROWS);
    expect(await loadLongestTotality(dir, [])).toEqual(new Map());
  });

  it("keeps 6m 23.2s for 2027 from the committed table", async () => {
    const longest = await loadLongestTotality(DATA_DIR, ["2027-08-02"]);
    expect(longest.get("2027-08-02")).toBe(383.2);
  });
});
