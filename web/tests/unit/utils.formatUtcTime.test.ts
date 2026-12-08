import { describe, expect, it } from "vitest";
import { formatUtcTime } from "../../src/utils.js";

describe("formatUtcTime", () => {
  it("writes the time of day in UTC, to the second", () => {
    expect(formatUtcTime("2027-08-02T08:47:15.000Z")).toBe("08:47:15");
  });
});
