import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Place, PlaceAnswer } from "../../../src/api/place.js";
import { SpotPanel } from "../../../src/components/SpotPanel.js";

// A path, since jsdom gives import.meta.url an http scheme
const RECORDED_FILE = join(
  import.meta.dirname,
  "../../../../tests/fixtures/nominatim-sanlucar.json",
);

// What Nominatim answered for Sanlúcar de Barrameda, recorded for the API's tests
const SANLUCAR: Place = JSON.parse(readFileSync(RECORDED_FILE, "utf8"));

const POINT = { lng: -6.352, lat: 36.778 };
const COORDINATES = "36.78° N · 6.35° W";

const SOURCE = {
  name: "© OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  licence: "ODbL",
};

// Answers the place lookup with the given handler, which gets the request's signal
function mockApi(answer: (signal: AbortSignal) => Promise<unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => answer(init!.signal!)),
  );
}

// The answer to a lookup that succeeds with the given place
function found(place: Place | null) {
  return async () => ({
    ok: true,
    json: async (): Promise<PlaceAnswer> => ({ place, source: SOURCE }),
  });
}

// A button outside the panel, such as the map or the eclipse picker, removed when the test ends
function outsideButton() {
  const button = document.createElement("button");
  document.body.append(button);
  onTestFinished(() => button.remove());
  return button;
}

function panel() {
  return screen.getByRole("complementary", { name: "Spot" });
}

// The panel's header lines, top to bottom: country, name, region and coordinates
function headerLines() {
  return [...panel().querySelectorAll("header p, header h2")].map((line) => line.textContent);
}

describe("SpotPanel", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("asks for the point's place and says it's looking it up until it arrives", () => {
    mockApi(() => new Promise(() => {}));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    expect(fetch).toHaveBeenCalledWith("/api/place?lat=36.778&lon=-6.352", expect.anything());
    expect(panel().getAttribute("aria-busy")).toBe("true");
    expect(headerLines()).toEqual(["—", "Looking up…", "—", COORDINATES]);
  });

  it("names the place Nominatim recorded for Sanlúcar, with its region, country and source", async () => {
    mockApi(found(SANLUCAR));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    await waitFor(() => expect(panel().getAttribute("aria-busy")).toBe("false"));
    expect(headerLines()).toEqual(["Spain", "Sanlúcar de Barrameda", "Andalusia", COORDINATES]);
    const link = screen.getByRole("link", { name: SOURCE.name });
    expect(link.getAttribute("href")).toBe(SOURCE.url);
    expect(link.parentElement?.textContent).toBe("© OpenStreetMap contributors, ODbL, live");
  });

  it.each([
    [
      "the province when there's no state",
      { province: "Cádiz", county: "Northwest Coast" },
      "Cádiz",
    ],
    ["the province when the state is empty", { state: "", province: "Cádiz" }, "Cádiz"],
    [
      "the county when there's no state or province",
      { county: "Northwest Coast" },
      "Northwest Coast",
    ],
  ])("gives %s as the region", async (_label, address, region) => {
    mockApi(found({ name: "Somewhere", address }));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    await waitFor(() => expect(headerLines()[2]).toBe(region));
  });

  it("shows — for a place whose name, region and country are empty", async () => {
    mockApi(found({ name: "", address: { country: "", state: "", province: "", county: "" } }));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    await waitFor(() => expect(panel().getAttribute("aria-busy")).toBe("false"));
    expect(headerLines()).toEqual(["—", "—", "—", COORDINATES]);
  });

  it("shows — with the coordinates and source when there's no place there", async () => {
    mockApi(found(null));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    await waitFor(() => expect(panel().getAttribute("aria-busy")).toBe("false"));
    expect(headerLines()).toEqual(["—", "—", "—", COORDINATES]);
    expect(screen.getByRole("link", { name: SOURCE.name })).toBeTruthy();
    expect(screen.queryByText("Place lookup unavailable")).toBeNull();
  });

  it("says the lookup is unavailable, with the coordinates and no source, when it fails", async () => {
    mockApi(async () => ({ ok: false, status: 504 }));
    render(<SpotPanel point={POINT} onClose={() => {}} />);
    await waitFor(() => expect(screen.getByText("Place lookup unavailable")).toBeTruthy());
    expect(headerLines()).toEqual(["—", "—", "—", COORDINATES]);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("cancels the lookup when it closes before the answer arrives", () => {
    mockApi(() => new Promise(() => {}));
    const { unmount } = render(<SpotPanel point={POINT} onClose={() => {}} />);
    unmount();
    const signal = vi.mocked(fetch).mock.calls[0]![1]!.signal!;
    expect(signal.aborted).toBe(true);
  });

  it("gives the focus back to what had it before it opened when it closes with the focus inside", () => {
    mockApi(() => new Promise(() => {}));
    const map = outsideButton();
    map.focus();
    const { unmount } = render(<SpotPanel point={POINT} onClose={() => {}} />);
    screen.getByRole("button", { name: "Close spot" }).focus();
    unmount();
    expect(document.activeElement).toBe(map);
  });

  it("leaves the focus where the user moved it when it closes", () => {
    mockApi(() => new Promise(() => {}));
    const map = outsideButton();
    const picker = outsideButton();
    map.focus();
    const { unmount } = render(<SpotPanel point={POINT} onClose={() => {}} />);
    picker.focus();
    unmount();
    expect(document.activeElement).toBe(picker);
  });

  it("closes on Escape, and stops listening once it's gone", () => {
    mockApi(() => new Promise(() => {}));
    const onClose = vi.fn();
    const { unmount } = render(<SpotPanel point={POINT} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Escape through the latest onClose after a rerender", () => {
    mockApi(() => new Promise(() => {}));
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(<SpotPanel point={POINT} onClose={first} />);
    rerender(<SpotPanel point={POINT} onClose={latest} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(latest).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
  });

  it("closes from its close button", async () => {
    mockApi(() => new Promise(() => {}));
    const onClose = vi.fn();
    render(<SpotPanel point={POINT} onClose={onClose} />);
    await act(async () => screen.getByRole("button", { name: "Close spot" }).click());
    expect(onClose).toHaveBeenCalledOnce();
  });
});
