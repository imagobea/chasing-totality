# SpotPanel (#115)

## Context

Clicking the map opens SpotPanel, which says what the clicked point offers for the eclipse. Its sections arrive one issue at a time, each with its own part of this plan.

## Shared decisions

- **One panel per point:** a new click replaces the panel and its data; close or Escape clears it.
- **Endpoint shape:** whether each section gets its own endpoint or one endpoint returns everything for a spot is settled later.
- **States:** each section shows loading, its data, no data (`—` or a short note), and unavailable when its source fails. The panel never collapses while loading.
- **Sources:** each section names its source and how fresh it is, linked, in the legend's style.

## Header (#116)

### Decisions

- **Source:** the API asks Nominatim live for the place at the point: town or borough level (zoom 12), English names, generic client name with no personal details.
- **Response:** passes on everything Nominatim gives for the point (address parts, display name, licence) with our source credit. We trim it once we know what the panel renders.
- **Click and marker:** a map-level click selects the point and marks it with a plain marker.
- **Shown:** country as kicker, place name, region, coordinates, close button, and the source line: "© OpenStreetMap contributors" with an ODbL link, marked as live. Styling is a first pass.
- **Left out:** "Spot NN / NN", dropped with saved spots.
- **Validation:** lat ±90 and lon ±180, finite, else 422. MapLibre sends valid values, so this only guards the API.
- **Live-source pattern:** built for Nominatim only. Sky and fares decide later whether to share it.
- **Rate limiting our own endpoint:** out of scope.

### Nominatim usage

- **Throttle:** at most one upstream request per second for the whole server.
- **Timeout:** about 3 s, the wait for a turn included.
- **Cache:** answers already fetched are kept in memory, so clicking near the same place again doesn't ask Nominatim. No prefetching. Keyed on coordinates rounded to about 100 m, fine enough not to mix up neighbouring towns, last 1,000 kept, no expiry.

### Edge cases

- **Sea, or no place:** a 200 with no place, cached like any answer; the header shows the coordinates and `—`.
- **Nominatim slow or down:** a timeout is 504, other upstream errors are 502, neither cached, both logged. The panel says the lookup is unavailable, not just `—`.
- **Server busy:** a request still queued when its time runs out fails as a timeout.
- **Stale answers:** a new click cancels the request in flight.

### Commits

1. This plan.
2. API endpoint: Nominatim client, cache, throttle, timeout, error mapping. Tests: validation, a hit, a cache hit, sea, timeout, upstream error, throttle, a smoke test on a recorded response.
3. SpotPanel: click opens it with a marker, close and Escape clear it, the header shows the API's answer. Tests through the app: open, replace, close, Escape, a cancelled stale request, no place, lookup unavailable.

### Deviations and findings

- **Validation:** Fastify's schema lets `Infinity` and numbers too big for a double (`1e400`) through, range checks included, so the route rejects non-finite values itself.
- **Double-click:** a click waits a moment before it selects its point, so a double-click still zooms the map.

## Travel advisory (#117)

### Decisions

- **Source:** the advisories snapshot the app already holds for the map. The panel finds the shape that contains the clicked point, in the frontend: no new endpoint, no request, and the panel always agrees with the map's hatching.
- **Why not the header's country:** Nominatim and the UK sometimes split places differently. E.g. Nominatim puts Laayoune in Morocco, while the UK gives it Western Sahara's advice. Our shapes follow the UK's split, and keep working when Nominatim is down.
- **Good enough, not exact:** it only needs to be right for most points on Earth, so the first shape that contains the point wins.
- **Shown:** the UK page the advice comes from ("UK advice for Western Sahara"), level, latest change note, last update date, link to the GOV.UK page, and the source line with the snapshot's retrieval date and the OGL credit.
- **Level:** first pass shows every status in the snapshot as text (avoid all travel or all but essential travel, to the whole place or to parts), both when a place has both, plus the legend's hatch as the non-colour signal. Wording refined later.
- **Parts:** says the UK advises against travel to parts of the place, never that the point itself is safe or unsafe.
- **Left out:** the last review date, how the shape was matched to its UK page, and Natural Earth's name and code.
- **Validation:** none, since the point comes from the map and never reaches the API.

### Edge cases

- **Sea, or a place with no UK page** (the UK itself): "No advisory data".
- **On a border:** no ranking between the shapes that match; a point in a gap between the rounded shapes gets "No advisory data".
- **Antimeridian:** nothing special, since the shapes are split at ±180° and the clicked point is wrapped.
- **Disputed places:** the header may name another country (Morocco for Laayoune); the section names the UK page it quotes, so both read sensibly.
- **Advisories not in yet, or failed to load:** the shared loading and unavailable states.
- **Past eclipse:** the legend's note that advisories aren't shown for past eclipses.

### Commits

1. This plan, renamed from the header's plan to cover the whole panel.
2. Finding the advisory at a point. Tests: inside and outside, a hole, a multipolygon, near the antimeridian, the first match on a border, a smoke test on the committed snapshot for a 2027 point in Spain and one in Western Sahara.
3. The advisory section in SpotPanel. Tests through the panel and the app: whole, parts, none, no shape, loading, unavailable, past eclipse.

### Deviations and findings
