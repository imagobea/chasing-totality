import { act, cleanup, render } from "@testing-library/react";
import { AttributionControl, MapLibreMap, ScaleControl } from "maplibre-gl";
import polygonClipping from "polygon-clipping";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Advisories } from "../../../src/api/advisories.js";
import type { Airports } from "../../../src/api/airports.js";
import type { Bbox, Isolines } from "../../../src/api/eclipses.js";
import {
  ADVISORIES_LAYERS,
  ADVISORIES_SOURCE_ID,
  advisoriesSource,
  hatchImageId,
} from "../../../src/map/advisories.js";
import { SELECT_DELAY_MS, TRAVEL_MINZOOM } from "../../../src/map/constants.js";
import {
  AIRPORT_ICON_ID,
  AIRPORT_ICON_OPTIONS,
  AIRPORTS_LAYERS,
  AIRPORTS_SOURCE_ID,
  airportsSource,
  loadAirportIcon,
} from "../../../src/map/airports.js";
import { EclipseMap } from "../../../src/map/EclipseMap.js";
import {
  DURATION_BANDS_LAYERS,
  DURATION_BANDS_SOURCE_ID,
  durationBandsSource,
  ISOLINES_LAYERS,
  ISOLINES_SOURCE_ID,
  isolinesSource,
} from "../../../src/map/isolines.js";
import { createMapStatusStore } from "../../../src/map/mapStatus.js";
import { advisories } from "../../helpers/advisories.js";
import { airports } from "../../helpers/airports.js";
import { isolines } from "../../helpers/isolines.js";

// jsdom has no WebGL, so MapLibre is replaced by a map that only records calls
const map = vi.hoisted(() => ({
  on: vi.fn(),
  addControl: vi.fn(),
  removeControl: vi.fn(),
  addSource: vi.fn(),
  addLayer: vi.fn(),
  addImage: vi.fn(),
  getSource: vi.fn(),
  // Knows the layers added so far, as MapLibre does
  getLayer: vi.fn((id: string) => map.addLayer.mock.calls.find(([layer]) => layer.id === id)?.[0]),
  // The base map's style, down to its first label layer
  getStyle: vi.fn(() => ({ layers: [{ id: "place", type: "symbol" }] })),
  fitBounds: vi.fn(),
  getZoom: vi.fn(() => 2),
  remove: vi.fn(),
  setProjection: vi.fn(),
  setLayoutProperty: vi.fn(),
}));

// A source once it has been added: the duration bands, the isolines or the airports
const source = vi.hoisted(() => ({ setData: vi.fn() }));

// The attribution control, whose element stands in for MapLibre's credits
const attribution = vi.hoisted(() => {
  const element = document.createElement("details");
  return { element, onAdd: vi.fn(() => element), onRemove: vi.fn() };
});

// The scale control, which only needs to be told apart from other controls
const scale = vi.hoisted(() => ({ stands: "for the scale bar" }));

// The markers made so far, each recording where it went and whether it was removed
const markers = vi.hoisted(
  () =>
    [] as {
      setLngLat: ReturnType<typeof vi.fn>;
      addTo: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    }[],
);

// jsdom can't draw images, so the airport icon is a stand-in that loads at once
const icon = vi.hoisted(() => ({ stands: "for the airport icon" }));
vi.mock("../../../src/map/airports.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/map/airports.js")>()),
  loadAirportIcon: vi.fn(async () => icon),
}));

// The real geometry library, which a test can make fail the way odd geometry does
vi.mock("polygon-clipping", async (importOriginal) => {
  const { default: clipping } = await importOriginal<{ default: typeof polygonClipping }>();
  return { default: { ...clipping, difference: vi.fn(clipping.difference) } };
});

vi.mock("maplibre-gl", () => ({
  // A function, not an arrow, so the component can call it with new
  MapLibreMap: vi.fn(function () {
    return map;
  }),
  AttributionControl: vi.fn(function () {
    return attribution;
  }),
  ScaleControl: vi.fn(function () {
    return scale;
  }),
  Marker: vi.fn(function () {
    const marker = { setLngLat: vi.fn(() => marker), addTo: vi.fn(() => marker), remove: vi.fn() };
    markers.push(marker);
    return marker;
  }),
  setWorkerUrl: vi.fn(),
}));

// What a cleared source is given
const NO_FEATURES = { type: "FeatureCollection", features: [] };

// Two eclipses' bboxes and isolines, as App passes them
const BBOX_2027: Bbox = [-46, -14, 92, 38];
const BBOX_2028: Bbox = [74, -52, 182, -9];
const ISOLINES_2027 = isolines(0, 60, 120);
const ISOLINES_2028 = isolines(0, 60);

// The airports around each eclipse's path, as App passes them
const AIRPORTS_2027 = airports("AGP", "LXR");
const AIRPORTS_2028 = airports("SYD");

// Places worldwide, as App passes them
const ADVISORIES = advisories("whole", "parts", "none");

// The layers added from one source, in the order they were added
function layersFrom(sourceId: string) {
  return map.addLayer.mock.calls
    .map(([layer]) => layer)
    .filter((layer) => layer.source === sourceId);
}

// The visibility last set on each advisories layer, in the layers' order
function advisoriesVisibility() {
  return ADVISORIES_LAYERS.map(
    ({ id }) =>
      map.setLayoutProperty.mock.calls.findLast(
        ([layer, property]) => layer === id && property === "visibility",
      )?.[2],
  );
}

// Runs the callback the component registered for a map event
function fire(event: string, payload?: unknown) {
  const [, listener] = map.on.mock.calls.find(([name]) => name === event)!;
  act(() => listener(payload));
}

// Fakes setTimeout for this test only, so a click's wait can be skipped
function useFakeTimeouts() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

// Loads the style, then lets the airport icon finish loading
async function loadStyle() {
  fire("load");
  await act(async () => {});
}

// The props App passes, with a fresh slot for the attribution
function mapProps(
  isolines: Isolines | null,
  airports: Airports | null = null,
  advisories: Advisories | null = null,
) {
  return {
    bbox: null,
    isolines,
    airports,
    advisories,
    showAdvisories: true,
    spot: null,
    onSelect: vi.fn(),
    mapStatus: createMapStatusStore(),
    attributionRef: { current: document.createElement("div") },
  };
}

describe("EclipseMap", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    map.getSource.mockReset();
    map.getLayer.mockReset();
    markers.length = 0;
  });

  it("adds nothing until the style has loaded", () => {
    render(<EclipseMap {...mapProps(ISOLINES_2027)} />);
    expect(map.addSource).not.toHaveBeenCalled();
    expect(map.addLayer).not.toHaveBeenCalled();
  });

  it("adds nothing without isolines, airports or advisories", async () => {
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    expect(map.addSource).not.toHaveBeenCalled();
    expect(map.addLayer).not.toHaveBeenCalled();
  });

  it("adds nothing when the map goes away before the icon loads", async () => {
    const { unmount } = render(<EclipseMap {...mapProps(ISOLINES_2027)} />);
    fire("load");
    unmount();
    await act(async () => {});
    expect(map.addImage).not.toHaveBeenCalledWith(AIRPORT_ICON_ID, icon, AIRPORT_ICON_OPTIONS);
    expect(map.addSource).not.toHaveBeenCalled();
  });

  it("warns and still adds everything, airports without their icon, when the icon fails to load", async () => {
    const error = new Error("not found");
    vi.mocked(loadAirportIcon).mockRejectedValueOnce(error);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<EclipseMap {...mapProps(ISOLINES_2027, AIRPORTS_2027)} />);
    await loadStyle();
    expect(warn).toHaveBeenCalledWith(expect.any(String), error);
    expect(map.addImage).not.toHaveBeenCalledWith(AIRPORT_ICON_ID, icon, AIRPORT_ICON_OPTIONS);
    expect(map.addSource).toHaveBeenCalledWith(ISOLINES_SOURCE_ID, isolinesSource(ISOLINES_2027));
    expect(map.addSource).toHaveBeenCalledWith(AIRPORTS_SOURCE_ID, airportsSource(AIRPORTS_2027));
  });

  it("reports the wrapped cursor position, and null when it leaves the map", () => {
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    const wrapped = { lng: -170, lat: 36 };
    fire("mousemove", { lngLat: { wrap: () => wrapped } });
    expect(props.mapStatus.get().cursor).toEqual(wrapped);
    fire("mouseout");
    expect(props.mapStatus.get().cursor).toBeNull();
  });

  it("selects the wrapped point the user clicks once no second click follows", () => {
    useFakeTimeouts();
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    const wrapped = { lng: -6.35, lat: 36.78 };
    fire("click", { lngLat: { wrap: () => wrapped } });
    vi.advanceTimersByTime(SELECT_DELAY_MS - 1);
    expect(props.onSelect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith(wrapped);
  });

  it("selects nothing on a double-click, which zooms instead", () => {
    useFakeTimeouts();
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    fire("click", { lngLat: { wrap: () => ({ lng: 1, lat: 2 }) } });
    fire("click", { lngLat: { wrap: () => ({ lng: 1, lat: 2 }) } });
    fire("dblclick");
    vi.advanceTimersByTime(SELECT_DELAY_MS);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("selects only the last of two clicks too far apart for a double-click", () => {
    useFakeTimeouts();
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    fire("click", { lngLat: { wrap: () => ({ lng: 1, lat: 2 }) } });
    fire("click", { lngLat: { wrap: () => ({ lng: 3, lat: 4 }) } });
    vi.advanceTimersByTime(SELECT_DELAY_MS);
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith({ lng: 3, lat: 4 });
  });

  it("selects nothing when the map goes away before the click's wait is over", () => {
    useFakeTimeouts();
    const props = mapProps(null);
    const { unmount } = render(<EclipseMap {...props} />);
    fire("click", { lngLat: { wrap: () => ({ lng: 1, lat: 2 }) } });
    unmount();
    vi.advanceTimersByTime(SELECT_DELAY_MS);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("selects through the latest onSelect after a rerender", () => {
    useFakeTimeouts();
    const props = mapProps(null);
    const { rerender } = render(<EclipseMap {...props} />);
    const onSelect = vi.fn();
    rerender(<EclipseMap {...props} onSelect={onSelect} />);
    fire("click", { lngLat: { wrap: () => ({ lng: 1, lat: 2 }) } });
    vi.advanceTimersByTime(SELECT_DELAY_MS);
    expect(onSelect).toHaveBeenCalledWith({ lng: 1, lat: 2 });
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("reports the zoom once loaded, and again as it changes", async () => {
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    expect(props.mapStatus.get().zoom).toBeNull();
    await loadStyle();
    expect(props.mapStatus.get().zoom).toBe(2);
    map.getZoom.mockReturnValueOnce(5.83);
    fire("zoom");
    expect(props.mapStatus.get().zoom).toBe(5.83);
  });

  it("shows no scale bar below the travel zoom", async () => {
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    map.getZoom.mockReturnValueOnce(TRAVEL_MINZOOM - 0.1);
    fire("zoom");
    expect(map.addControl).not.toHaveBeenCalled();
  });

  it("shows a scale bar in km, bottom-right, once zoomed in to the travel zoom", async () => {
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    map.getZoom.mockReturnValueOnce(TRAVEL_MINZOOM);
    fire("zoom");
    expect(ScaleControl).toHaveBeenCalledWith({ unit: "metric" });
    expect(map.addControl).toHaveBeenCalledExactlyOnceWith(scale, "bottom-right");
  });

  it("shows the scale bar at load when the map starts zoomed in", async () => {
    map.getZoom.mockReturnValueOnce(TRAVEL_MINZOOM);
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    expect(map.addControl).toHaveBeenCalledExactlyOnceWith(scale, "bottom-right");
  });

  it("adds the scale bar once while zooming in further", async () => {
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    map.getZoom.mockReturnValueOnce(TRAVEL_MINZOOM).mockReturnValueOnce(TRAVEL_MINZOOM + 1);
    fire("zoom");
    fire("zoom");
    expect(map.addControl).toHaveBeenCalledOnce();
  });

  it("removes the scale bar once when zoomed back out below the travel zoom", async () => {
    render(<EclipseMap {...mapProps(null)} />);
    await loadStyle();
    map.getZoom
      .mockReturnValueOnce(TRAVEL_MINZOOM)
      .mockReturnValueOnce(TRAVEL_MINZOOM - 0.1)
      .mockReturnValueOnce(TRAVEL_MINZOOM - 1);
    fire("zoom");
    fire("zoom");
    fire("zoom");
    expect(map.removeControl).toHaveBeenCalledExactlyOnceWith(scale);
  });

  it("puts the attribution in the given slot", () => {
    const props = mapProps(null);
    render(<EclipseMap {...props} />);
    // The map's own control is off, so the credits show once
    expect(MapLibreMap).toHaveBeenCalledWith(
      expect.objectContaining({ attributionControl: false }),
    );
    expect(AttributionControl).toHaveBeenCalledWith(
      expect.objectContaining({ customAttribution: expect.stringContaining("MapLibre") }),
    );
    expect(props.attributionRef.current.contains(attribution.element)).toBe(true);
  });

  it("removes the map and its attribution when unmounted", () => {
    const { unmount } = render(<EclipseMap {...mapProps(ISOLINES_2027)} />);
    unmount();
    expect(attribution.onRemove).toHaveBeenCalledOnce();
    expect(map.remove).toHaveBeenCalledOnce();
  });

  it("clears the cursor and zoom when unmounted with the mouse still over the map", async () => {
    const props = mapProps(null);
    const { unmount } = render(<EclipseMap {...props} />);
    await loadStyle();
    fire("mousemove", { lngLat: { wrap: () => ({ lng: -5.6, lat: 36 }) } });
    unmount();
    expect(props.mapStatus.get()).toEqual({ cursor: null, zoom: null });
  });

  it("adds the isolines once the style has loaded", async () => {
    render(<EclipseMap {...mapProps(ISOLINES_2027)} />);
    await loadStyle();
    expect(map.addSource).toHaveBeenCalledWith(ISOLINES_SOURCE_ID, isolinesSource(ISOLINES_2027));
    expect(layersFrom(ISOLINES_SOURCE_ID)).toEqual(ISOLINES_LAYERS);
  });

  it("adds the isolines' outlines under the base map's labels, and the bands under them", async () => {
    render(<EclipseMap {...mapProps(ISOLINES_2027)} />);
    await loadStyle();
    expect(map.addSource).toHaveBeenCalledWith(
      DURATION_BANDS_SOURCE_ID,
      durationBandsSource(ISOLINES_2027),
    );
    const added = map.addLayer.mock.calls.slice(0, ISOLINES_LAYERS.length + 1);
    expect(added).toEqual([
      [ISOLINES_LAYERS[0], "place"],
      [ISOLINES_LAYERS[1], "place"],
      [ISOLINES_LAYERS[2], undefined],
      ...DURATION_BANDS_LAYERS.map((layer) => [layer, ISOLINES_LAYERS[0]!.id]),
    ]);
  });

  it("warns and still shows the isolines and airports when the bands can't be cut", async () => {
    // Two isolines, so there is a band to cut
    const given = isolines(0, 60);
    const error = new Error("Unable to complete output ring");
    vi.mocked(polygonClipping.difference).mockImplementationOnce(() => {
      throw error;
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<EclipseMap {...mapProps(given, AIRPORTS_2027)} />);
    await loadStyle();
    expect(warn).toHaveBeenCalledWith(expect.any(String), error);
    expect(layersFrom(DURATION_BANDS_SOURCE_ID)).toEqual([]);
    expect(layersFrom(ISOLINES_SOURCE_ID)).toEqual(ISOLINES_LAYERS);
    expect(layersFrom(AIRPORTS_SOURCE_ID)).toEqual(AIRPORTS_LAYERS);
  });

  it("adds the airports and their icon on top of everything", async () => {
    render(<EclipseMap {...mapProps(ISOLINES_2027, AIRPORTS_2027)} />);
    await loadStyle();
    // The id the airports layer draws, not the base map's own "airport"
    expect(map.addImage).toHaveBeenCalledWith(AIRPORT_ICON_ID, icon, AIRPORT_ICON_OPTIONS);
    expect(map.addSource).toHaveBeenCalledWith(AIRPORTS_SOURCE_ID, airportsSource(AIRPORTS_2027));
    // Last and with no beforeId, so they go above the isolines and the base map's labels
    const added = map.addLayer.mock.calls.slice(-AIRPORTS_LAYERS.length);
    expect(added).toEqual(AIRPORTS_LAYERS.map((layer) => [layer, undefined]));
  });

  it("adds the advisories with their hatches, which are in before the map is ready", async () => {
    render(<EclipseMap {...mapProps(null, null, ADVISORIES)} />);
    await loadStyle();
    const hatches = map.addImage.mock.calls.filter(([id]) =>
      [hatchImageId("whole"), hatchImageId("parts")].includes(id),
    );
    expect(hatches).toHaveLength(2);
    expect(map.addSource).toHaveBeenCalledWith(ADVISORIES_SOURCE_ID, advisoriesSource(ADVISORIES));
    expect(layersFrom(ADVISORIES_SOURCE_ID)).toEqual(ADVISORIES_LAYERS);
    // Every hatch is in before the first layer that draws one
    expect(Math.max(...map.addImage.mock.invocationCallOrder)).toBeLessThan(
      Math.min(...map.addLayer.mock.invocationCallOrder),
    );
  });

  it("adds the advisories under the bands when they arrive after the isolines", async () => {
    const props = mapProps(ISOLINES_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} advisories={ADVISORIES} />);
    const added = map.addLayer.mock.calls.slice(-ADVISORIES_LAYERS.length);
    expect(added).toEqual(ADVISORIES_LAYERS.map((layer) => [layer, DURATION_BANDS_LAYERS[0]!.id]));
  });

  it("hides the advisories for a past eclipse, and shows them again without adding them twice", async () => {
    const props = mapProps(null, null, ADVISORIES);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} showAdvisories={false} />);
    expect(advisoriesVisibility()).toEqual(["none", "none"]);
    rerender(<EclipseMap {...props} showAdvisories={true} />);
    expect(advisoriesVisibility()).toEqual(["visible", "visible"]);
    expect(map.addSource.mock.calls.filter(([id]) => id === ADVISORIES_SOURCE_ID)).toHaveLength(1);
    expect(source.setData).not.toHaveBeenCalled();
  });

  it("adds the advisories hidden when they arrive for a past eclipse", async () => {
    const props = { ...mapProps(null), showAdvisories: false };
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    // No layers to hide until the advisories are in
    expect(map.setLayoutProperty).not.toHaveBeenCalled();
    rerender(<EclipseMap {...props} advisories={ADVISORIES} />);
    expect(layersFrom(ADVISORIES_SOURCE_ID)).toEqual(ADVISORIES_LAYERS);
    expect(advisoriesVisibility()).toEqual(["none", "none"]);
  });

  it("marks no point until the style has loaded", () => {
    render(<EclipseMap {...mapProps(null)} spot={{ lng: 1, lat: 2 }} />);
    expect(markers).toEqual([]);
  });

  it("marks the selected point, moves the mark to a new one and removes it once there's none", async () => {
    const props = mapProps(null);
    const { rerender } = render(<EclipseMap {...props} spot={{ lng: 1, lat: 2 }} />);
    await loadStyle();
    expect(markers).toHaveLength(1);
    expect(markers[0]!.setLngLat).toHaveBeenCalledWith({ lng: 1, lat: 2 });
    expect(markers[0]!.addTo).toHaveBeenCalledWith(map);

    rerender(<EclipseMap {...props} spot={{ lng: 3, lat: 4 }} />);
    expect(markers[0]!.remove).toHaveBeenCalled();
    expect(markers[1]!.setLngLat).toHaveBeenCalledWith({ lng: 3, lat: 4 });

    rerender(<EclipseMap {...props} spot={null} />);
    expect(markers[1]!.remove).toHaveBeenCalled();
    expect(markers).toHaveLength(2);
  });

  it("fits the map to the whole path of each eclipse picked, before its isolines arrive", async () => {
    const props = { ...mapProps(null), bbox: BBOX_2027 };
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} bbox={BBOX_2028} />);
    expect(map.fitBounds.mock.calls.map(([bbox]) => bbox)).toEqual([BBOX_2027, BBOX_2028]);
  });

  it("fits the map once the style has loaded when the bbox came first", async () => {
    render(<EclipseMap {...mapProps(null)} bbox={BBOX_2027} />);
    expect(map.fitBounds).not.toHaveBeenCalled();
    await loadStyle();
    expect(map.fitBounds).toHaveBeenCalledExactlyOnceWith(BBOX_2027);
  });

  // The user may have panned by then
  it("doesn't fit the map again when the isolines arrive", async () => {
    const props = { ...mapProps(null), bbox: BBOX_2027 };
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} isolines={ISOLINES_2027} />);
    expect(map.fitBounds).toHaveBeenCalledOnce();
  });

  it("adds the isolines when they arrive after the style", async () => {
    const props = mapProps(null);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} isolines={ISOLINES_2027} />);
    expect(map.addSource).toHaveBeenCalledWith(ISOLINES_SOURCE_ID, isolinesSource(ISOLINES_2027));
  });

  it("adds the airports on top of the isolines when they arrive after them", async () => {
    const props = mapProps(ISOLINES_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    expect(map.addSource).not.toHaveBeenCalledWith(AIRPORTS_SOURCE_ID, expect.anything());
    rerender(<EclipseMap {...props} airports={AIRPORTS_2027} />);
    const added = map.addLayer.mock.calls.slice(-AIRPORTS_LAYERS.length);
    expect(added).toEqual(AIRPORTS_LAYERS.map((layer) => [layer, undefined]));
  });

  it("adds the isolines' labels under the airports when the airports arrive first", async () => {
    const props = mapProps(null, AIRPORTS_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    rerender(<EclipseMap {...props} isolines={ISOLINES_2027} />);
    const labels = ISOLINES_LAYERS.filter((layer) => layer.type === "symbol");
    expect(map.addLayer.mock.calls.filter(([layer]) => labels.includes(layer))).toEqual(
      labels.map((layer) => [layer, AIRPORTS_LAYERS[0]!.id]),
    );
  });

  it("clears the isolines and their bands when there are none, and adds them back when they return", async () => {
    const props = mapProps(ISOLINES_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    map.getSource.mockReturnValue(source);
    rerender(<EclipseMap {...props} isolines={null} />);
    expect(map.getSource).toHaveBeenCalledWith(ISOLINES_SOURCE_ID);
    expect(map.getSource).toHaveBeenCalledWith(DURATION_BANDS_SOURCE_ID);
    expect(source.setData.mock.calls).toEqual([[NO_FEATURES], [NO_FEATURES]]);
    rerender(<EclipseMap {...props} isolines={ISOLINES_2028} />);
    expect(source.setData).toHaveBeenCalledWith(isolinesSource(ISOLINES_2028).data);
    expect(source.setData).toHaveBeenCalledWith(durationBandsSource(ISOLINES_2028).data);
  });

  it("clears the airports when there are none, and adds them back when they return", async () => {
    const props = mapProps(ISOLINES_2027, AIRPORTS_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    map.getSource.mockReturnValue(source);
    rerender(<EclipseMap {...props} airports={null} />);
    expect(source.setData).toHaveBeenLastCalledWith(NO_FEATURES);
    rerender(<EclipseMap {...props} airports={AIRPORTS_2028} />);
    expect(source.setData).toHaveBeenLastCalledWith(AIRPORTS_2028);
    expect(layersFrom(AIRPORTS_SOURCE_ID)).toEqual(AIRPORTS_LAYERS);
  });

  it("swaps the isolines and airports on the same map when they change", async () => {
    const props = mapProps(ISOLINES_2027, AIRPORTS_2027);
    const { rerender } = render(<EclipseMap {...props} />);
    await loadStyle();
    map.getSource.mockReturnValue(source);
    rerender(<EclipseMap {...props} isolines={ISOLINES_2028} airports={AIRPORTS_2028} />);
    expect(source.setData).toHaveBeenCalledWith(isolinesSource(ISOLINES_2028).data);
    expect(source.setData).toHaveBeenCalledWith(AIRPORTS_2028);
    for (const id of [ISOLINES_SOURCE_ID, AIRPORTS_SOURCE_ID]) {
      expect(map.addSource.mock.calls.filter(([added]) => added === id)).toHaveLength(1);
    }
    expect(layersFrom(ISOLINES_SOURCE_ID)).toEqual(ISOLINES_LAYERS);
    expect(layersFrom(AIRPORTS_SOURCE_ID)).toEqual(AIRPORTS_LAYERS);
    expect(map.addImage.mock.calls.filter(([id]) => id === AIRPORT_ICON_ID)).toHaveLength(1);
    expect(MapLibreMap).toHaveBeenCalledOnce();
  });
});
