import type { CSSProperties } from "react";
import { advisoryAt } from "../advisoryAt.js";
import type { Advisories, AlertStatus } from "../api/advisories.js";
import { type Coordinates, formatDate } from "../utils.js";

type SpotAdvisoryProps = {
  // The point clicked on the map
  point: Coordinates;
  // The advisories on the map; null until they arrive or when they can't be fetched
  advisories: Advisories | null;
  // Whether the advisories failed to load
  failed: boolean;
  // Whether the eclipse is past, when advisories aren't shown
  past: boolean;
};

// Each UK status in words, first pass taken from the snapshot's own names
const LEVELS: Record<AlertStatus, string> = {
  avoid_all_travel_to_whole_country: "Avoid all travel to the whole country",
  avoid_all_but_essential_travel_to_whole_country:
    "Avoid all but essential travel to the whole country",
  avoid_all_travel_to_parts: "Avoid all travel to parts",
  avoid_all_but_essential_travel_to_parts: "Avoid all but essential travel to parts",
};

// The UK's travel advice for the place whose shape holds the point, as the map hatches it
export function SpotAdvisory({ point, advisories, failed, past }: SpotAdvisoryProps) {
  const advisory = advisories && !past ? advisoryAt(advisories, point) : null;
  // The travel advice's source, as opposed to the shapes'
  const source = advisories?.sources.find(({ fields }) => fields === "fcdo");
  // Why there's no advice to show, in the order it applies
  const note = past
    ? "Travel advisories aren’t shown for past eclipses."
    : failed
      ? "Advisories unavailable"
      : !advisories
        ? "Looking up…"
        : "No advisory data";

  return (
    <section className="spot-section" aria-labelledby="spot-advisory">
      <h3 id="spot-advisory" className="spot-section-name">
        Travel advisory
      </h3>
      {advisory ? (
        <>
          <p className="spot-line">UK advice for {advisory.fcdo.country.name}</p>
          <ul className="layer-key spot-levels">
            {advisory.fcdo.alert_status.length === 0 ? (
              <li>No advice against travel</li>
            ) : (
              advisory.fcdo.alert_status.map((status) => (
                <li key={status}>
                  {/* The map's hatch, so its density, not its colour alone, tells the levels apart */}
                  <span
                    className="hatch"
                    style={
                      {
                        "--hatch-width": `var(--advisory-hatch-${advisory.state}-width)`,
                        "--hatch-spacing": `var(--advisory-hatch-${advisory.state}-spacing)`,
                      } as CSSProperties
                    }
                    aria-hidden="true"
                  />
                  {LEVELS[status]}
                </li>
              ))
            )}
          </ul>
          {advisory.state === "parts" && (
            <p className="spot-line spot-muted">
              The advice covers parts of {advisory.fcdo.country.name}, which may or may not include
              this spot.
            </p>
          )}
          <p className="spot-line spot-muted">
            Updated {formatDate(advisory.fcdo.public_updated_at.slice(0, 10))}:{" "}
            {advisory.fcdo.change_description}
          </p>
          <p className="spot-line">
            <a href={advisory.fcdo.url} target="_blank" rel="noreferrer">
              Full advice on GOV.UK
            </a>
          </p>
          {advisories && source && (
            <p className="spot-source">
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.name}
              </a>
              ,{" "}
              {source.licenceUrl ? (
                <a href={source.licenceUrl} target="_blank" rel="noreferrer">
                  {source.licence}
                </a>
              ) : (
                source.licence
              )}
              , {formatDate(advisories.retrieved)}
            </p>
          )}
        </>
      ) : (
        <p className="spot-line spot-muted">{note}</p>
      )}
    </section>
  );
}
