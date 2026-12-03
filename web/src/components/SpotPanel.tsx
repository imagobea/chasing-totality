import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { fetchPlace, type Place, type PlaceAnswer } from "../api/place.js";
import { type Coordinates, formatCoordinates } from "../utils.js";

type SpotPanelProps = {
  // The point clicked on the map
  point: Coordinates;
  // Clears the selection, from the close button or Escape
  onClose: () => void;
  // The panel's sections under the header, such as the travel advisory
  children?: ReactNode;
};

// Where the place lookup is at: under way, answered (with a place or none), or failed
type Lookup =
  { status: "loading" } | { status: "done"; answer: PlaceAnswer } | { status: "failed" };

// The place's region: its state, or the nearest level down when it has none. Empty text counts as
// none here and in the header, since Nominatim can send an empty name.
function regionOf(place: Place | null) {
  const address = place?.address;
  return address?.state || address?.province || address?.county;
}

// The selected point's data, over the map's top-right corner. Shown once per point, so a new
// point starts afresh.
export function SpotPanel({ point, onClose, children }: SpotPanelProps) {
  const [lookup, setLookup] = useState<Lookup>({ status: "loading" });
  const panelRef = useRef<HTMLElement>(null);
  // The latest onClose, without listening anew each time it changes
  const close = useEffectEvent(onClose);

  useEffect(() => {
    // Cancelled if the panel closes before the answer arrives; an answer already in is ignored
    const controller = new AbortController();
    const { signal } = controller;
    fetchPlace(point, signal)
      .then((answer) => {
        if (!signal.aborted) setLookup({ status: "done", answer });
      })
      // A cancel isn't a failure
      .catch(() => {
        if (!signal.aborted) setLookup({ status: "failed" });
      });
    return () => controller.abort();
  }, [point]);

  // Focus goes back to what had it before the panel opened, usually the map, when the panel closes
  // with the focus inside it or lost with it. Focus the user moved elsewhere stays there.
  useEffect(() => {
    const previous = document.activeElement;
    const panel = panelRef.current;
    return () => {
      const focus = document.activeElement;
      const lost = focus === null || focus === document.body || panel?.contains(focus);
      if (lost && previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  // Escape anywhere on the page closes the panel, except while a dropdown is open: that Escape
  // only collapses the dropdown
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const answer = lookup.status === "done" ? lookup.answer : null;
  const place = answer?.place ?? null;
  const loading = lookup.status === "loading";

  return (
    <aside ref={panelRef} className="spot-panel" aria-label="Spot" aria-busy={loading}>
      <header className="spot-header">
        <div>
          <p className="kicker">{place?.address?.country || "—"}</p>
          <h2 className="spot-name">{loading ? "Looking up…" : place?.name || "—"}</h2>
          <p className="spot-region">{regionOf(place) || "—"}</p>
          <p className="spot-coordinates">{formatCoordinates(point)}</p>
        </div>
        <button type="button" className="spot-close" aria-label="Close spot" onClick={onClose}>
          ×
        </button>
      </header>
      {lookup.status === "failed" && <p className="spot-note">Place lookup unavailable</p>}
      {answer && (
        <p className="spot-source">
          <a href={answer.source.url} target="_blank" rel="noreferrer">
            {answer.source.name}
          </a>
          , {answer.source.licence}, live
        </p>
      )}
      {children}
    </aside>
  );
}
