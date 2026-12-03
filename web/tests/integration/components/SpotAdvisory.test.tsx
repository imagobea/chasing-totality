import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Advisories } from "../../../src/api/advisories.js";
import { SpotAdvisory } from "../../../src/components/SpotAdvisory.js";
import { advisories } from "../../helpers/advisories.js";

// Inside Place 0, Place 1 and Place 2, and outside every place
const IN_FIRST = { lng: 0.5, lat: 0.5 };
const IN_SECOND = { lng: 1.5, lat: 0.5 };
const IN_THIRD = { lng: 2.5, lat: 0.5 };
const OUTSIDE = { lng: 10, lat: 10 };

function show(
  point: { lng: number; lat: number },
  places: Advisories | null,
  { failed = false, showAdvisories = true } = {},
) {
  render(
    <SpotAdvisory
      point={point}
      advisories={places}
      failed={failed}
      showAdvisories={showAdvisories}
    />,
  );
  return screen.getByRole("region", { name: "Travel advisory" });
}

// The section's rating, read beside its dot; null when it shows none
function rating(section: HTMLElement) {
  return section.querySelector("[data-state]")?.textContent ?? null;
}

describe("SpotAdvisory", () => {
  afterEach(cleanup);

  it("says advisories aren't shown for a past eclipse, even once they're in", () => {
    const section = show(IN_FIRST, advisories("whole"), { showAdvisories: false });
    expect(section.textContent).toContain("Travel advisories aren’t shown for past eclipses.");
    expect(rating(section)).toBeNull();
  });

  it("says the advisories are unavailable when they failed to load", () => {
    const section = show(IN_FIRST, null, { failed: true });
    expect(section.textContent).toContain("Advisories unavailable");
  });

  it("says it's looking up until the advisories arrive", () => {
    const section = show(IN_FIRST, null);
    expect(section.textContent).toContain("Looking up…");
  });

  it("says there's no data for a point outside every place, e.g. at sea", () => {
    const section = show(OUTSIDE, advisories("whole"));
    expect(section.textContent).toContain("No advisory data");
    expect(rating(section)).toBeNull();
  });

  it("rates a place advised against as a whole AVOID, for leisure travel across it", () => {
    const section = show(IN_FIRST, advisories("whole", "parts"));
    expect(section.textContent).toContain("UK advice for Place 0");
    expect(rating(section)).toBe("AVOID");
    expect(section.textContent).toContain("Leisure travel across Place 0 is advised against.");
    expect(section.textContent).not.toContain("may or may not");
  });

  it("rates a place advised against in parts CAUTION, without saying whether the spot is in them", () => {
    const section = show(IN_SECOND, advisories("whole", "parts"));
    expect(section.textContent).toContain("UK advice for Place 1");
    expect(rating(section)).toBe("CAUTION");
    expect(section.textContent).toContain(
      "Leisure travel to parts of Place 1 is advised against. This spot may or may not be one of them.",
    );
  });

  it("rates a place without advice against travel OK", () => {
    const section = show(IN_THIRD, advisories("whole", "parts", "none"));
    expect(section.textContent).toContain("UK advice for Place 2");
    expect(rating(section)).toBe("OK");
    expect(section.textContent).toContain("No advice against travel to Place 2.");
  });

  it("gives the latest change with its day and links to the full advice", () => {
    const section = show(IN_FIRST, advisories("whole"));
    expect(section.textContent).toContain("Updated 30 JUL 2026: Latest update for Place 0.");
    const link = within(section).getByRole("link", { name: "Full advice on GOV.UK" });
    expect(link.getAttribute("href")).toBe("https://www.gov.uk/foreign-travel-advice/place-0");
  });

  it("credits the advice's source, its licence and the day it was retrieved", () => {
    const section = show(IN_FIRST, advisories("whole"));
    const source = within(section).getByRole("link", { name: "UK FCDO travel advice" });
    expect(source.getAttribute("href")).toBe("https://www.gov.uk/foreign-travel-advice");
    const licence = within(section).getByRole("link", { name: "Open Government Licence v3.0" });
    expect(licence.getAttribute("href")).toBe(
      "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    );
    expect(source.parentElement?.textContent).toBe(
      "UK FCDO travel advice, Open Government Licence v3.0, 16 NOV 2026",
    );
  });
});
