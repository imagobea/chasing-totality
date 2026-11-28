import { useEffect, useEffectEvent, useState } from "react";
import { fetchPlace, type Place, type PlaceAnswer } from "../api/place.js";
import { type Coordinates, formatCoordinates } from "../utils.js";

type SpotPanelProps = {
  // The point clicked on the map
  point: Coordinates;
  // Clears the selection, from the close button or Escape
  onClose: () => void;
};

// Where the place lookup is at: under way, answered (with a place or none), or failed
type Lookup =
  { status: "loading" } | { status: "done"; answer: PlaceAnswer } | { status: "failed" };

// The place's region: its state, or the nearest level down when it has none
function regionOf(place: Place | null) {
  const address = place?.address;
  return address?.state ?? address?.province ?? address?.county;
}

// The selected point's data, over the map's top-right corner. Shown once per point, so a new
// point starts afresh.
export function SpotPanel({ point, onClose }: SpotPanelProps) {
  const [lookup, setLookup] = useState<Lookup>({ status: "loading" });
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

  // Escape closes the panel wherever the focus is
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
    <aside className="spot-panel" aria-label="Spot" aria-busy={loading}>
      <header className="spot-header">
        <div>
          <p className="kicker">{place?.address?.country ?? "—"}</p>
          <h2 className="spot-name">{loading ? "Looking up…" : (place?.name ?? "—")}</h2>
          <p className="spot-region">{regionOf(place) ?? "—"}</p>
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
    </aside>
  );
}
