import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Totality } from "../../../src/api/eclipses.js";
import { SpotTotality } from "../../../src/components/SpotTotality.js";

const POINT = { lng: -5.318, lat: 36.735 };
const TOTALITY_URL = "/api/eclipses/2027-08-02/totality?lat=36.735&lon=-5.318";

// What the API answers 5 km inside the northern limit in S Spain, in 2027
const TOTALITY: Totality = {
  start: "2027-08-02T08:47:15.000Z",
  end: "2027-08-02T08:48:35.000Z",
  durationSeconds: 79.9,
  longestSeconds: 383.2,
  shareOfLongest: 0.209,
  sunAltitude: 38.4,
};

// Answers the totality lookup with the given handler, which gets the request's signal
function mockApi(answer: (signal: AbortSignal) => Promise<unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => answer(init!.signal!)),
  );
}

// The answer to a lookup that succeeds with the given totality
function found(totality: Totality | null) {
  return async () => ({ ok: true, json: async () => ({ totality }) });
}

function show(date: string | null = "2027-08-02") {
  render(<SpotTotality date={date} point={POINT} />);
  return screen.getByRole("region", { name: "Totality" });
}

describe("SpotTotality", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("asks for nothing and shows — until there's an eclipse", () => {
    mockApi(found(TOTALITY));
    const section = show(null);
    expect(fetch).not.toHaveBeenCalled();
    expect(section.textContent).toContain("—");
  });

  it("asks for the eclipse's totality at the point and says it's looking up until it arrives", () => {
    mockApi(() => new Promise(() => {}));
    const section = show();
    expect(fetch).toHaveBeenCalledWith(TOTALITY_URL, expect.anything());
    expect(section.textContent).toContain("Looking up…");
  });

  it("shows how long totality lasts at the point", async () => {
    mockApi(found(TOTALITY));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("1m 20s"));
  });

  it("shows its share of the eclipse's longest totality as a bar and a caption", async () => {
    mockApi(found(TOTALITY));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("21% OF MAX (6m 23s)"));
    const bar = within(section).getByRole("meter", {
      name: "Share of the eclipse's longest totality",
    });
    expect(bar.getAttribute("aria-valuenow")).toBe("21");
  });

  it("shows when totality starts and ends at the point, in UTC", async () => {
    mockApi(found(TOTALITY));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("From 08:47:15 to 08:48:35 UTC"));
  });

  it("shows the Sun's altitude during totality, to the whole degree", async () => {
    mockApi(found(TOTALITY));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("Sun altitude 38°"));
  });

  it("says there's no totality outside the path", async () => {
    mockApi(found(null));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("No totality here"));
  });

  it("says totality is unavailable when the lookup fails", async () => {
    mockApi(async () => ({ ok: false, status: 500 }));
    const section = show();
    await waitFor(() => expect(section.textContent).toContain("Totality unavailable"));
  });

  it("cancels the lookup when it goes away", () => {
    mockApi(
      (signal) =>
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    );
    const { unmount } = render(<SpotTotality date="2027-08-02" point={POINT} />);
    const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal;
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
