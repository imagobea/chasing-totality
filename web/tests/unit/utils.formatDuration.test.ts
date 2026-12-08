import { describe, expect, it } from "vitest";
import { formatDuration } from "../../src/utils.js";

describe("formatDuration", () => {
  it.each([
    [79.9, "1m 20s"],
    [383.2, "6m 23s"],
    [59.5, "1m 00s"],
    [125, "2m 05s"],
    [0.4, "0m 00s"],
  ])("writes %s s as %s, to the whole second", (seconds, written) => {
    expect(formatDuration(seconds)).toBe(written);
  });
});
