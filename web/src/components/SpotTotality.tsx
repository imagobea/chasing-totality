import { useEffect, useState } from "react";
import { fetchTotality, type TotalityAnswer } from "../api/eclipses.js";
import { type Coordinates, formatDuration, formatUtcTime } from "../utils.js";

type SpotTotalityProps = {
  // The selected eclipse; null until the eclipse list arrives, or when it can't be fetched
  date: string | null;
  // The point clicked on the map
  point: Coordinates;
};

// Where the totality lookup is at: under way, answered (with totality or none), or failed
type Lookup =
  { status: "loading" } | { status: "done"; answer: TotalityAnswer } | { status: "failed" };

// Totality at the point for the selected eclipse, asked of the API once per point and eclipse
export function SpotTotality({ date, point }: SpotTotalityProps) {
  const [lookup, setLookup] = useState<Lookup>({ status: "loading" });

  useEffect(() => {
    if (date === null) return;
    // Cancelled if the panel closes before the answer arrives; an answer already in is ignored
    const controller = new AbortController();
    const { signal } = controller;
    fetchTotality(date, point, signal)
      .then((answer) => {
        if (!signal.aborted) setLookup({ status: "done", answer });
      })
      // A cancel isn't a failure
      .catch(() => {
        if (!signal.aborted) setLookup({ status: "failed" });
      });
    return () => controller.abort();
  }, [date, point]);

  const totality = lookup.status === "done" ? lookup.answer.totality : null;
  // The share of the eclipse's longest totality, as a whole percentage; 0 when there is none
  const percent = Math.round((totality?.shareOfLongest ?? 0) * 100);
  // Why there's no totality to show, in the order it applies
  const note =
    date === null
      ? "—"
      : lookup.status === "loading"
        ? "Looking up…"
        : lookup.status === "failed"
          ? "Totality unavailable"
          : "No totality here";

  return (
    <section className="spot-section" aria-labelledby="spot-totality">
      <h3 id="spot-totality" className="spot-section-name">
        Totality
      </h3>
      {totality ? (
        <>
          <p className="spot-figure">{formatDuration(totality.durationSeconds)}</p>
          {/* The bar's fill is the share; the caption repeats it in words */}
          <div
            className="spot-bar"
            role="meter"
            aria-label="Share of the eclipse's longest totality"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div className="spot-bar-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="spot-caption">
            {percent}% of max ({formatDuration(totality.longestSeconds)})
          </p>
          <p className="spot-line">
            From {formatUtcTime(totality.start)} to {formatUtcTime(totality.end)} UTC
          </p>
          {/* At mid-eclipse, which falls mid-totality, to the whole degree */}
          <p className="spot-line">Sun altitude {Math.round(totality.sunAltitude)}°</p>
        </>
      ) : (
        <p className="spot-line spot-muted">{note}</p>
      )}
    </section>
  );
}
