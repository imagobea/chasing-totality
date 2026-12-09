import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Advisories } from "../../src/api/advisories.js";
import type { Airports } from "../../src/api/airports.js";
import type { Bbox, Isolines } from "../../src/api/eclipses.js";
import type { Coordinates } from "../../src/utils.js";
import { StrictMode } from "react";
import { App } from "../../src/App.js";
import { advisories } from "../helpers/advisories.js";
import { airports } from "../helpers/airports.js";
import { isolines } from "../helpers/isolines.js";

// The map has its own tests and needs WebGL, so a stand-in shows the bbox it fits, the names of the
// isolines it was given, which tell the eclipses apart, the IATA codes of its airports, its
// advisories' states while they show and the point it marks, with a button per point to click
vi.mock("../../src/map/EclipseMap.js", () => ({
  EclipseMap: ({
    bbox,
    isolines,
    airports,
    advisories,
    showAdvisories,
    spot,
    onSelect,
  }: {
    bbox: Bbox | null;
    isolines: Isolines | null;
    airports: Airports | null;
    advisories: Advisories | null;
    showAdvisories: boolean;
    spot: Coordinates | null;
    onSelect: (point: Coordinates) => void;
  }) => (
    <div role="region" aria-label="Map">
      <p aria-label="Fit">{bbox?.join(",")}</p>
      <p aria-label="Isolines">
        {isolines?.features.map(({ properties }) => properties.name).join(",")}
      </p>
      <p aria-label="Airports">{airports?.features.map(({ id }) => id).join(",")}</p>
      <p aria-label="Advisories">
        {showAdvisories && advisories?.features.map(({ properties }) => properties.state).join(",")}
      </p>
      <p aria-label="Marked">{spot && `${spot.lng},${spot.lat}`}</p>
      <button onClick={() => onSelect({ lng: -6.352, lat: 36.778 })}>Click Sanlúcar</button>
      <button onClick={() => onSelect({ lng: -8.5, lat: 36.5 })}>Click the sea</button>
      <button onClick={() => onSelect({ lng: 1.5, lat: 0.5 })}>Click Place 1</button>
    </div>
  ),
}));

// The bbox around each date's path, as the eclipse list gives it
const BBOXES: Record<string, Bbox> = {
  "2027-08-02": [-46, -14, 92, 38],
  "2028-07-22": [74, -52, 182, -9],
};

// A bbox for the other dates the tests list
const OTHER_BBOX: Bbox = [0, 0, 10, 10];

// What the API serves for each date's isolines
const ISOLINES: Record<string, Isolines> = {
  "2027-08-02": isolines(0, 60, 120),
  "2028-07-22": isolines(0, 60),
};

// The airports' bbox around each date's path, as App asks for it: 3° each way, rounded outwards
const AIRPORTS_BBOX_2027 = "-49,-17,95,41";
const AIRPORTS_BBOX_2028 = "71,-55,185,-6";

// What the API serves for the airports around each date's path, by bbox
const AIRPORTS: Record<string, Airports> = {
  [AIRPORTS_BBOX_2027]: airports("AGP", "LXR"),
  [AIRPORTS_BBOX_2028]: airports("SYD"),
};

// What the API serves for every place's advisory
const ADVISORIES = advisories("whole", "parts", "none");

// What the layers panel says instead of the airports and advisories for a past eclipse
const PAST_NOTE = "Airports and travel advisories aren’t shown for past eclipses.";

// What the API serves for the place at each point clicked
const PLACES: Record<string, unknown> = {
  "36.778,-6.352": { name: "Sanlúcar de Barrameda", address: { country: "Spain" } },
  "36.5,-8.5": null,
  "0.5,1.5": null,
};

// What the API answers for totality at each point clicked, the same for every eclipse
const TOTALITY: Record<string, unknown> = {
  "36.778,-6.352": {
    start: "2027-08-02T08:47:15.000Z",
    end: "2027-08-02T08:48:35.000Z",
    durationSeconds: 79.9,
    longestSeconds: 383.2,
    shareOfLongest: 0.209,
    sunAltitude: 38.4,
  },
  "36.5,-8.5": null,
  "0.5,1.5": null,
};

const ISOLINES_URL = /^\/api\/eclipses\/(.+)\/isolines$/;
const TOTALITY_URL = /^\/api\/eclipses\/(.+)\/totality\?lat=(.+)&lon=(.+)$/;
const PLACE_URL = /^\/api\/place\?lat=(.+)&lon=(.+)$/;
const AIRPORTS_URL = /^\/api\/airports\?bbox=(.+)$/;

// The answer to a fetch that succeeds with the given body
function ok(body: unknown) {
  return { ok: true, json: async () => body };
}

// The answer to /api/eclipses listing the given dates, each with its bbox
function eclipseList(...dates: string[]) {
  return ok(dates.map((date) => ({ date, bbox: BBOXES[date] ?? OTHER_BBOX })));
}

// The given body, or not found when there is none, as the API answers
function okOrNotFound(body: unknown) {
  return body === undefined ? { ok: false, status: 404 } : ok(body);
}

// The answer to /api/place for the point, as "lat,lon", with its place from PLACES
function placeAt(point: string) {
  return ok({ place: PLACES[point], source: { name: "OSM", url: "", licence: "ODbL" } });
}

// An answer that never comes, failing as fetch does once the request is cancelled
function pendingUntilAborted(signal: AbortSignal) {
  return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
}

// Answers /api/eclipses with the given handler, each date's isolines, each bbox's airports, the
// advisories, each point's place and each eclipse's totality at a point with the given handlers or
// ISOLINES, AIRPORTS, ADVISORIES, PLACES and TOTALITY, and the health check with ok. Every handler
// but the eclipses' also gets the request's signal.
function mockApi(
  eclipses: () => Promise<unknown>,
  {
    isolines = async (date) => okOrNotFound(ISOLINES[date]),
    airports = async (bbox) => okOrNotFound(AIRPORTS[bbox]),
    advisories = async () => ok(ADVISORIES),
    place = async (point) => placeAt(point),
    totality = async (_date, point) => ok({ totality: TOTALITY[point] }),
  }: {
    isolines?: (date: string, signal: AbortSignal) => Promise<unknown>;
    airports?: (bbox: string, signal: AbortSignal) => Promise<unknown>;
    advisories?: (signal: AbortSignal) => Promise<unknown>;
    place?: (point: string, signal: AbortSignal) => Promise<unknown>;
    totality?: (date: string, point: string, signal: AbortSignal) => Promise<unknown>;
  } = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/eclipses") return eclipses();
      if (url === "/api/advisories") return advisories(init!.signal!);
      const point = PLACE_URL.exec(url);
      if (point) return place(`${point[1]},${point[2]}`, init!.signal!);
      const spot = TOTALITY_URL.exec(url);
      if (spot) return totality(spot[1]!, `${spot[2]},${spot[3]}`, init!.signal!);
      const date = ISOLINES_URL.exec(url)?.[1];
      if (date) return isolines(date, init!.signal!);
      const bbox = AIRPORTS_URL.exec(url)?.[1];
      return bbox ? airports(bbox, init!.signal!) : ok({ status: "ok" });
    }),
  );
}

// The signal App gave the request to the URL
function signalOf(url: string) {
  const call = vi.mocked(fetch).mock.calls.find(([called]) => called === url);
  return call?.[1]?.signal;
}

// How the map stand-in shows a date's isolines
function shownIsolines(date: string) {
  return ISOLINES[date]!.features.map(({ properties }) => properties.name).join(",");
}

// The bbox the map fits
function mapFit() {
  return within(screen.getByRole("region", { name: "Map" })).getByLabelText("Fit").textContent;
}

// The names of the isolines on the map
function mapIsolines() {
  return within(screen.getByRole("region", { name: "Map" })).getByLabelText("Isolines").textContent;
}

// The IATA codes of the airports on the map
function mapAirports() {
  return within(screen.getByRole("region", { name: "Map" })).getByLabelText("Airports").textContent;
}

// The states of the advisories on the map
function mapAdvisories() {
  return within(screen.getByRole("region", { name: "Map" })).getByLabelText("Advisories")
    .textContent;
}

// The airports' source line in the layers panel
function airportsSourceLine() {
  const group = within(screen.getByRole("region", { name: "Airports" }));
  return group.getByRole("paragraph").textContent;
}

// The advisories' source line in the layers panel, above the credit once they arrive
function advisoriesSourceLine() {
  const group = within(screen.getByRole("region", { name: "Travel advisories" }));
  return group.getAllByRole("paragraph")[0]?.textContent;
}

// The point the map marks
function mapMarked() {
  return within(screen.getByRole("region", { name: "Map" })).getByLabelText("Marked").textContent;
}

function spotPanel() {
  return screen.queryByRole("complementary", { name: "Spot" });
}

// The spot panel's totality section
function spotTotality() {
  return within(spotPanel()!).getByRole("region", { name: "Totality" });
}

// The spot panel's travel advisory section
function spotAdvisory() {
  return within(spotPanel()!).getByRole("region", { name: "Travel advisory" });
}

function picker() {
  return screen.getByRole<HTMLSelectElement>("combobox", { name: /eclipse/i });
}

describe("App", () => {
  beforeEach(() => {
    // Only Date, so waitFor's timers still run; a fixed today keeps the tests' dates upcoming or past
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 21, 9));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("selects the first upcoming eclipse once the dates arrive", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02", "2028-07-22"));
    render(<App />);
    expect(picker().disabled).toBe(true);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    expect(picker().disabled).toBe(false);
  });

  it("selects an eclipse happening today", async () => {
    vi.setSystemTime(new Date(2026, 9, 14, 9));
    // There are no isolines for this eclipse
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2026-10-14", "2027-08-02"));
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    expect(picker().value).toBe("2026-10-14");
    expect(screen.getByText("T−0 D")).toBeTruthy();
  });

  it("selects the first eclipse once every eclipse is past", async () => {
    vi.setSystemTime(new Date(2028, 7, 1, 9));
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"));
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    expect(picker().value).toBe("2027-08-02");
    expect(screen.getByText("T−0 D")).toBeTruthy();
  });

  it("cancels the eclipse list download when the app goes away", () => {
    mockApi(() => new Promise(() => {}));
    const { unmount } = render(<App />);
    unmount();
    expect(signalOf("/api/eclipses")?.aborted).toBe(true);
  });

  // StrictMode mounts twice in dev, cancelling the first mount's download
  it("ignores an eclipse list that arrives after a remount cancelled it", async () => {
    let answerFirst: (answer: unknown) => void = () => {};
    let calls = 0;
    mockApi(() =>
      ++calls === 1
        ? new Promise((resolve) => (answerFirst = resolve))
        : Promise.resolve(eclipseList("2028-07-22")),
    );
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await waitFor(() => expect(picker().value).toBe("2028-07-22"));
    await act(async () => answerFirst(eclipseList("2027-08-02")));
    expect(picker().value).toBe("2028-07-22");
  });

  it("selects the eclipse the user picks", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"));
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    expect(picker().value).toBe("2028-07-22");
    expect(screen.getByText("T−640 D")).toBeTruthy();
  });

  it("shows the selected eclipse's isolines on the map", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"));
    render(<App />);
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2027-08-02")));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2028-07-22")));
  });

  it("fits the map to each eclipse picked without waiting for its isolines", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      isolines: () => new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapFit()).toBe(BBOXES["2027-08-02"]!.join(",")));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    expect(mapFit()).toBe(BBOXES["2028-07-22"]!.join(","));
    expect(mapIsolines()).toBe("");
  });

  it("clears the previous eclipse's isolines as soon as another is picked", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      isolines: (date) =>
        date === "2027-08-02" ? Promise.resolve(ok(ISOLINES[date])) : new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2027-08-02")));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapIsolines()).toBe(""));
  });

  it("ignores isolines that arrive after another date was picked", async () => {
    let answer2027: (answer: unknown) => void = () => {};
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      isolines: (date) =>
        date === "2027-08-02"
          ? new Promise((resolve) => (answer2027 = resolve))
          : Promise.resolve(ok(ISOLINES[date])),
    });
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2028-07-22")));
    await act(async () => answer2027(ok(ISOLINES["2027-08-02"])));
    expect(mapIsolines()).toBe(shownIsolines("2028-07-22"));
  });

  it("cancels the previous eclipse's isolines download, without a warning, when another is picked", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      isolines: (date, signal) =>
        date === "2027-08-02" ? pendingUntilAborted(signal) : Promise.resolve(ok(ISOLINES[date])),
    });
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2028-07-22")));
    expect(signalOf("/api/eclipses/2027-08-02/isolines")?.aborted).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns and shows no isolines when they can't be fetched", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      isolines: async (date) =>
        date === "2027-08-02" ? ok(ISOLINES[date]) : { ok: false, status: 500 },
    });
    render(<App />);
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2027-08-02")));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error)));
    expect(mapIsolines()).toBe("");
  });

  it("asks for no airports while a past eclipse is selected", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02"), {
      isolines: () => new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapAirports()).toBe("AGP,LXR"));
    fireEvent.change(picker(), { target: { value: "2026-08-12" } });
    await waitFor(() => expect(mapAirports()).toBe(""));
    // Only the upcoming eclipse's airports were asked for
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => AIRPORTS_URL.test(url))).toEqual([
      `/api/airports?bbox=${AIRPORTS_BBOX_2027}`,
    ]);
  });

  it("shows the airports around the selected eclipse's path on the map", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"));
    render(<App />);
    await waitFor(() => expect(mapAirports()).toBe("AGP,LXR"));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapAirports()).toBe("SYD"));
  });

  it("asks for the airports without waiting for the isolines", async () => {
    mockApi(async () => eclipseList("2027-08-02"), { isolines: () => new Promise(() => {}) });
    render(<App />);
    await waitFor(() => expect(mapAirports()).toBe("AGP,LXR"));
    expect(mapIsolines()).toBe("");
  });

  it("credits the airports' source in the layers panel once they arrive", async () => {
    mockApi(async () => eclipseList("2027-08-02"));
    render(<App />);
    expect(airportsSourceLine()).toBe("—");
    await waitFor(() => expect(airportsSourceLine()).toBe("OurAirports, 25 OCT 2026"));
  });

  it("clears the previous eclipse's airports as soon as another is picked", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      airports: (bbox) =>
        bbox === AIRPORTS_BBOX_2027 ? Promise.resolve(ok(AIRPORTS[bbox])) : new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapAirports()).toBe("AGP,LXR"));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapAirports()).toBe(""));
    expect(airportsSourceLine()).toBe("—");
  });

  it("ignores airports that arrive after another eclipse was picked", async () => {
    let answer2027: (answer: unknown) => void = () => {};
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      airports: (bbox) =>
        bbox === AIRPORTS_BBOX_2027
          ? new Promise((resolve) => (answer2027 = resolve))
          : Promise.resolve(ok(AIRPORTS[bbox])),
    });
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapAirports()).toBe("SYD"));
    await act(async () => answer2027(ok(AIRPORTS[AIRPORTS_BBOX_2027])));
    expect(mapAirports()).toBe("SYD");
  });

  it("cancels the previous eclipse's airports download, without a warning, when another is picked", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      airports: (bbox, signal) =>
        bbox === AIRPORTS_BBOX_2027
          ? pendingUntilAborted(signal)
          : Promise.resolve(ok(AIRPORTS[bbox])),
    });
    render(<App />);
    await waitFor(() => expect(picker().disabled).toBe(false));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapAirports()).toBe("SYD"));
    expect(signalOf(`/api/airports?bbox=${AIRPORTS_BBOX_2027}`)?.aborted).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns and shows no airports when they can't be fetched", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      airports: async (bbox) =>
        bbox === AIRPORTS_BBOX_2027 ? ok(AIRPORTS[bbox]) : { ok: false, status: 500 },
    });
    render(<App />);
    await waitFor(() => expect(mapAirports()).toBe("AGP,LXR"));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error)));
    expect(mapAirports()).toBe("");
    expect(airportsSourceLine()).toBe("—");
  });

  it("hides the advisories while a past eclipse is selected, without fetching them again", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02"), {
      isolines: () => new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapAdvisories()).toBe("whole,parts,none"));
    fireEvent.change(picker(), { target: { value: "2026-08-12" } });
    expect(mapAdvisories()).toBe("");
    fireEvent.change(picker(), { target: { value: "2027-08-02" } });
    expect(mapAdvisories()).toBe("whole,parts,none");
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/advisories")).toHaveLength(
      1,
    );
  });

  it("shows every place's advisory on the map, fetched once whatever the eclipse", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"));
    render(<App />);
    await waitFor(() => expect(mapAdvisories()).toBe("whole,parts,none"));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    await waitFor(() => expect(mapIsolines()).toBe(shownIsolines("2028-07-22")));
    expect(mapAdvisories()).toBe("whole,parts,none");
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/advisories")).toHaveLength(
      1,
    );
  });

  it("credits the advisories' source in the layers panel once they arrive", async () => {
    mockApi(async () => eclipseList("2027-08-02"));
    render(<App />);
    expect(advisoriesSourceLine()).toBe("—");
    await waitFor(() => expect(advisoriesSourceLine()).toBe("UK FCDO travel advice, 16 NOV 2026"));
  });

  it("warns and shows no advisories when they can't be fetched", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02"), {
      advisories: async () => ({ ok: false, status: 500 }),
    });
    render(<App />);
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error)));
    expect(mapAdvisories()).toBe("");
    expect(advisoriesSourceLine()).toBe("—");
  });

  it("cancels the advisories download, without a warning, when the app goes away", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(() => new Promise(() => {}), { advisories: pendingUntilAborted });
    const { unmount } = render(<App />);
    unmount();
    expect(signalOf("/api/advisories")?.aborted).toBe(true);
    // Lets the cancelled request fail
    await act(async () => {});
    expect(warn).not.toHaveBeenCalled();
  });

  // StrictMode mounts twice in dev, cancelling the first mount's download
  it("ignores advisories that arrive after a remount cancelled them", async () => {
    let answerFirst: (answer: unknown) => void = () => {};
    let calls = 0;
    mockApi(async () => eclipseList("2027-08-02"), {
      advisories: () =>
        ++calls === 1
          ? new Promise((resolve) => (answerFirst = resolve))
          : Promise.resolve(ok(ADVISORIES)),
    });
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await waitFor(() => expect(mapAdvisories()).toBe("whole,parts,none"));
    await act(async () => answerFirst(ok(advisories("none"))));
    expect(mapAdvisories()).toBe("whole,parts,none");
  });

  it("notes in the layers panel that a past eclipse shows no airports or advisories", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02"), {
      isolines: () => new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(airportsSourceLine()).toBe("OurAirports, 25 OCT 2026"));
    expect(screen.queryByText(PAST_NOTE)).toBeNull();
    fireEvent.change(picker(), { target: { value: "2026-08-12" } });
    expect(screen.getByText(PAST_NOTE)).toBeTruthy();
  });

  it("shows the layers panel over the map", () => {
    mockApi(async () => eclipseList());
    render(<App />);
    expect(screen.getByRole("complementary", { name: "Layers" })).toBeTruthy();
  });

  it("opens no spot panel until the map is clicked", () => {
    mockApi(async () => eclipseList());
    render(<App />);
    expect(spotPanel()).toBeNull();
    expect(mapMarked()).toBe("");
  });

  it("opens the spot panel for the point clicked, marked on the map", async () => {
    mockApi(async () => eclipseList());
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    expect(mapMarked()).toBe("-6.352,36.778");
    await waitFor(() =>
      expect(within(spotPanel()!).getByRole("heading", { level: 2 }).textContent).toBe(
        "Sanlúcar de Barrameda",
      ),
    );
  });

  it("replaces the spot with a new click, cancelling the previous lookup", () => {
    mockApi(async () => eclipseList(), { place: (_point, signal) => pendingUntilAborted(signal) });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    fireEvent.click(screen.getByRole("button", { name: "Click the sea" }));
    expect(mapMarked()).toBe("-8.5,36.5");
    expect(signalOf("/api/place?lat=36.778&lon=-6.352")?.aborted).toBe(true);
    expect(signalOf("/api/place?lat=36.5&lon=-8.5")?.aborted).toBe(false);
    expect(within(spotPanel()!).getByText("36.50° N · 8.50° W")).toBeTruthy();
  });

  it("drops the previous spot's place as soon as another point is clicked", async () => {
    mockApi(async () => eclipseList(), {
      place: (point, signal) =>
        point === "36.5,-8.5" ? pendingUntilAborted(signal) : Promise.resolve(placeAt(point)),
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    const heading = () => within(spotPanel()!).getByRole("heading", { level: 2 }).textContent;
    await waitFor(() => expect(heading()).toBe("Sanlúcar de Barrameda"));
    fireEvent.click(screen.getByRole("button", { name: "Click the sea" }));
    expect(heading()).toBe("Looking up…");
  });

  it("looks the place up afresh when the same point is clicked again, after a failure", async () => {
    let calls = 0;
    mockApi(async () => eclipseList(), {
      place: (_point, signal) =>
        ++calls === 1 ? Promise.resolve({ ok: false, status: 504 }) : pendingUntilAborted(signal),
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    await waitFor(() => expect(screen.getByText("Place lookup unavailable")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    expect(within(spotPanel()!).getByRole("heading", { level: 2 }).textContent).toBe("Looking up…");
    expect(screen.queryByText("Place lookup unavailable")).toBeNull();
  });

  it("closes the spot panel and clears the mark from its close button", () => {
    mockApi(async () => eclipseList());
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    fireEvent.click(screen.getByRole("button", { name: "Close spot" }));
    expect(spotPanel()).toBeNull();
    expect(mapMarked()).toBe("");
  });

  it("closes the spot panel and clears the mark on Escape", () => {
    mockApi(async () => eclipseList());
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(spotPanel()).toBeNull();
    expect(mapMarked()).toBe("");
  });

  it("closes the spot panel and clears the mark when another eclipse is picked, cancelling its lookup", async () => {
    mockApi(async () => eclipseList("2027-08-02", "2028-07-22"), {
      place: (_point, signal) => pendingUntilAborted(signal),
    });
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    fireEvent.change(picker(), { target: { value: "2028-07-22" } });
    expect(spotPanel()).toBeNull();
    expect(mapMarked()).toBe("");
    expect(signalOf("/api/place?lat=36.778&lon=-6.352")?.aborted).toBe(true);
  });

  it("shows totality at the clicked point for the selected eclipse, between the place and the advice", async () => {
    mockApi(async () => eclipseList("2027-08-02"));
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    await waitFor(() => expect(spotTotality().textContent).toContain("1m 20s"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/eclipses/2027-08-02/totality?lat=36.778&lon=-6.352",
      expect.anything(),
    );
    const sections = within(spotPanel()!).getAllByRole("region");
    expect(sections.map((section) => section.getAttribute("aria-labelledby"))).toEqual([
      "spot-totality",
      "spot-advisory",
    ]);
  });

  it("says there's no totality at a point outside the path", async () => {
    mockApi(async () => eclipseList("2027-08-02"));
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.click(screen.getByRole("button", { name: "Click the sea" }));
    await waitFor(() => expect(spotTotality().textContent).toContain("No totality here"));
  });

  it("says totality is unavailable when it can't be fetched", async () => {
    mockApi(async () => eclipseList("2027-08-02"), {
      totality: async () => ({ ok: false, status: 500 }),
    });
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    await waitFor(() => expect(spotTotality().textContent).toContain("Totality unavailable"));
  });

  it("shows totality for a past eclipse", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02"));
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.change(picker(), { target: { value: "2026-08-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    await waitFor(() => expect(spotTotality().textContent).toContain("1m 20s"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/eclipses/2026-08-12/totality?lat=36.778&lon=-6.352",
      expect.anything(),
    );
  });

  it("looks totality up afresh for a new click, cancelling the previous lookup", async () => {
    mockApi(async () => eclipseList("2027-08-02"), {
      totality: (_date, point, signal) =>
        point === "36.5,-8.5"
          ? pendingUntilAborted(signal)
          : Promise.resolve(ok({ totality: TOTALITY[point] })),
    });
    render(<App />);
    await waitFor(() => expect(picker().value).toBe("2027-08-02"));
    fireEvent.click(screen.getByRole("button", { name: "Click the sea" }));
    expect(spotTotality().textContent).toContain("Looking up…");
    fireEvent.click(screen.getByRole("button", { name: "Click Sanlúcar" }));
    expect(signalOf("/api/eclipses/2027-08-02/totality?lat=36.5&lon=-8.5")?.aborted).toBe(true);
    await waitFor(() => expect(spotTotality().textContent).toContain("1m 20s"));
  });

  it("shows the UK advice for the clicked point in the spot panel once the advisories arrive", async () => {
    let answer: (response: unknown) => void = () => {};
    mockApi(async () => eclipseList("2027-08-02"), {
      advisories: () => new Promise((resolve) => (answer = resolve)),
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Click Place 1" }));
    expect(spotAdvisory().textContent).toContain("Looking up…");
    await act(async () => answer(ok(ADVISORIES)));
    expect(spotAdvisory().textContent).toContain("UK advice for Place 1");
    expect(spotAdvisory().textContent).toContain("Leisure travel to parts of Place 1");
  });

  it("says in the spot panel that the advisories are unavailable when they can't be fetched", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockApi(async () => eclipseList("2027-08-02"), {
      advisories: async () => ({ ok: false, status: 500 }),
    });
    render(<App />);
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), expect.any(Error)));
    fireEvent.click(screen.getByRole("button", { name: "Click Place 1" }));
    expect(spotAdvisory().textContent).toContain("Advisories unavailable");
  });

  it("notes in the spot panel that a past eclipse shows no advisories", async () => {
    mockApi(async () => eclipseList("2026-08-12", "2027-08-02"), {
      isolines: () => new Promise(() => {}),
    });
    render(<App />);
    await waitFor(() => expect(mapAdvisories()).toBe("whole,parts,none"));
    fireEvent.change(picker(), { target: { value: "2026-08-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Click Place 1" }));
    expect(spotAdvisory().textContent).toContain(
      "Travel advisories aren’t shown for past eclipses.",
    );
  });

  it("leaves the picker and countdown empty when the dates can't be fetched", async () => {
    mockApi(async () => ({ ok: false, json: async () => ({}) }));
    render(<App />);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/eclipses", expect.anything()));
    // Lets the failed request settle; an uncaught rejection would also fail the run
    await act(async () => {});
    expect(picker().disabled).toBe(true);
    expect(screen.getByRole("option", { name: "—" })).toBeTruthy();
    expect(screen.getByText("T−— D")).toBeTruthy();
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => ISOLINES_URL.test(url) || AIRPORTS_URL.test(url))).toEqual([]);
  });
});
