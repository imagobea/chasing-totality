# SpotPanel (#115)

## Context

Clicking the map opens SpotPanel, which says what the clicked point offers for the eclipse. Its sections arrive one issue at a time, each with its own part of this plan.

## Shared decisions

- **One panel per point:** a new click replaces the panel and its data; close or Escape clears it.
- **Endpoint shape:** ~~whether each section gets its own endpoint or one endpoint returns everything for a spot is settled later~~ each section that needs the API gets its own endpoint, so a slow or failing source never holds up another.
- **Eclipse change:** picking another eclipse closes the panel (hence removes the marker), and cancels its requests.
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
- **Why not the header's country:** the snapshot has no country codes to match it on, and the advice would go whenever Nominatim is down. Both name the same country almost everywhere (see findings).
- **Good enough, not exact:** it only needs to be right for most points on Earth, so the first shape that contains the point wins.
- **Shown:** the UK page the advice comes from ("UK advice for Western Sahara"), level, latest change note, last update date, link to the GOV.UK page, and the source line with the snapshot's retrieval date and the OGL credit.
- **Level:** ~~first pass shows every status in the snapshot as text (avoid all travel or all but essential travel, to the whole place or to parts), both when a place has both, plus the legend's hatch as the non-colour signal. Wording refined later.~~ our own states, as in 082, rated OK, CAUTION or AVOID with a coloured dot, and a line on leisure travel (see findings).
- **Parts:** says leisure travel to parts of the place is advised against, and that the spot may or may not be one of them.
- **Left out:** the last review date, how the shape was matched to its UK page, and Natural Earth's name and code.
- **Validation:** none, since the point comes from the map and never reaches the API.

### Edge cases

- **Sea, or a place with no UK page** (the UK itself): "No advisory data".
- **On a border:** no ranking between the shapes that match; a point in a gap between the rounded shapes gets "No advisory data".
- **Antimeridian:** nothing special, since the shapes are split at ±180° and the clicked point is wrapped.
- **Header and section disagree:** they may name different countries. At 9.559° N, 24.546° E, the header says South Sudan, but the section shows "UK advice for Sudan", because our shapes put that point in Sudan. The section always says which country's advice it shows, so the user can see why they differ.
- **Advisories not in yet, or failed to load:** the shared loading and unavailable states.
- **Past eclipse:** the legend's note that advisories aren't shown for past eclipses.

### Commits

1. This plan, renamed from the header's plan to cover the whole panel.
2. Finding the advisory at a point. Tests: inside and outside, a hole, a multipolygon, near the antimeridian, the first match on a border, a smoke test on the committed snapshot for a 2027 point in Spain and one in Western Sahara.
3. The advisory section in SpotPanel. Tests through the panel and the app: whole, parts, none, no shape, loading, unavailable, past eclipse.

### Deviations and findings

- **Header and section check:** we picked 280 random points on land, 150 worldwide and 130 in the 2027 path, and compared the country Nominatim gives with the shape the section finds. Laayoune was looked up by hand.
  - Out of the 280, 13 were in Antarctica, where Nominatim returned no country. That leaves 267 to compare.
  - Out of the 267, 264 got the same country from both, 130 of which are in the 2027 path.
  - The other 3: Somaliland (under Somalia's UK page), a point 3 km from the Zambia–Zimbabwe border, and a point 22 km inside our Sudan shape that Nominatim puts in South Sudan.
  - Laayoune: both returned Morocco, but the UK files it under Western Sahara. Our Western Sahara shape only covers the strip east of the Berm, so Laayoune, Dakhla and Smara get Morocco's advice, on the map too. Accepted as is, since fixing it needs other shapes.
- **Level:** the first pass listed the UK's own statuses beside the legend's hatch, which brought back the split 082 had merged and used two vocabularies for one place. The panel now rates our states instead: OK, CAUTION or AVOID, with a dot whose colour repeats the word. Each line speaks of leisure travel, since that's what both UK levels advise against; "against travel" alone would overstate "all but essential".
- **Update date not checked at boot:** the server checks each place's state and shape, not the UK page fields the panel reads. The script fails if a page lacks its country or change note, but a page without its update date would be written without it, and the panel would fail on that place. Accepted as is.
- **Coastal towns and Ceuta/Melilla:** the 1:50m shapes miss some coastal towns by up to about 5 km, which then get "No advisory data", and put Ceuta and Melilla inside Morocco. Accepted for now; the switch to 1:10m shapes is #125.

## Totality (#118)

### Decisions

- **Source:** the engine, run by the API for the clicked point and the selected eclipse. No new data file.
- **Longest totality:** each eclipse's, the longest on NASA's path table (6m 23.2s for 2027), read and checked at boot with the other data.
- **Shown:** duration as the panel's largest number, a bar with its share of the eclipse's longest and the caption `NN% OF MAX (6m 23s)`, totality start and end in UTC, and the Sun's altitude at mid-eclipse. Styling is a first pass.
- **Past eclipses:** shown, unlike the advisory.
- **Validation:** as the header's, else 422; an eclipse with no data is 404.
- **Left out:** the eclipse's type, since the app covers total eclipses only; eclipse start and end, which have their own issue.

### Edge cases

- **Outside the path:** "No totality here".
- **Sun below the horizon:** not handled yet, so near the ends of the path a duration may show that can't be seen.
- **Loading or unavailable:** the shared states.

### Commits

1. This plan.
2. Endpoint: totality start, end and duration at the spot (none outside the path). Tests: validation, an eclipse with no data, in the path, outside it, a smoke test on two points by NASA's northern limit in S Spain for 2027, one just inside and one just outside.
3. Endpoint: the Sun's altitude.
4. Each eclipse's longest totality, read at boot. Tests: 2027's is 6m 23.2s; a missing or broken table stops the boot.
5. Endpoint: the share of the longest, based on previous commit.
6. Picking another eclipse closes the panel. Tests through the app: the panel and the marker go, and a request in flight is cancelled.
7. The totality section, between the header and the advisory: duration data only, loading and unavailable. Tests through the panel and the app: in the path, outside it, loading, unavailable, a past eclipse, a new click.
8. Section: totality start and end.
9. Section: the Sun's altitude.
10. Section: the bar and caption.

### Deviations and findings
