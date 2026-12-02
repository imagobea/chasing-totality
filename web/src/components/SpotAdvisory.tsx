import { advisoryAt } from "../advisoryAt.js";
import type { Advisories, AdvisoryState } from "../api/advisories.js";
import { type Coordinates, formatDate } from "../utils.js";

type SpotAdvisoryProps = {
  // The point clicked on the map
  point: Coordinates;
  // The advisories on the map; null until they arrive or when they can't be fetched
  advisories: Advisories | null;
  // Whether the advisories failed to load
  failed: boolean;
  // Whether the advisories show; false for a past eclipse
  showAdvisories: boolean;
};

// Each state as a rating, read with the dot beside it; "avoid all" and "all but essential" are one
// level, since a trip to see the eclipse is leisure
const RATINGS: Record<AdvisoryState, string> = {
  none: "OK",
  parts: "CAUTION",
  whole: "AVOID",
};

// What each state means for a leisure trip to the named place
function adviceLine(state: AdvisoryState, place: string) {
  if (state === "whole") return `Leisure travel across ${place} is advised against.`;
  if (state === "parts") {
    return `Leisure travel to parts of ${place} is advised against. This spot may or may not be one of them.`;
  }
  return `No advice against travel to ${place}.`;
}

// The UK's travel advice for the place whose shape holds the point, rated by the map's states
export function SpotAdvisory({ point, advisories, failed, showAdvisories }: SpotAdvisoryProps) {
  const advisory = advisories && showAdvisories ? advisoryAt(advisories, point) : null;
  // The travel advice's source, as opposed to the shapes'
  const source = advisories?.sources.find(({ fields }) => fields === "fcdo");
  // Why there's no advice to show, in the order it applies
  const note = !showAdvisories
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
          {/* The dot's colour repeats the rating, never replaces it */}
          <p className="spot-rating" data-state={advisory.state}>
            <span className="spot-rating-dot" aria-hidden="true" />
            {RATINGS[advisory.state]}
          </p>
          <p className="spot-line">{adviceLine(advisory.state, advisory.fcdo.country.name)}</p>
          <p className="spot-line spot-muted">
            Updated {formatDate(advisory.fcdo.public_updated_at.slice(0, 10))}:{" "}
            {advisory.fcdo.change_description}
          </p>
          <a className="spot-action" href={advisory.fcdo.url} target="_blank" rel="noreferrer">
            Full advice on GOV.UK
            {/* Opens in a new tab, as the arrow shows; the link's name stays the words alone */}
            <span className="spot-action-icon" aria-hidden="true" />
          </a>
          {/* There's always an advisories snapshot when an advisory was found, but TypeScript
          can't tell, so we check again before reading its retrieval date */}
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
