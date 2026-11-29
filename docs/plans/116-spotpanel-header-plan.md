# SpotPanel header (#116)

## Context

First slice of #115. A map click opens SpotPanel, and its header names the place. The API reverse-geocodes the point through Nominatim, the first live upstream source. This plan is a starting point: change it as the work shows what's needed.

## Decisions

- **Endpoint shape:** whether each panel section gets its own endpoint or one endpoint returns everything for a spot is settled later. For now the place lookup is its own endpoint.
- **Response:** passes on everything Nominatim gives for the point (address parts, display name, licence) with our source credit. We trim it once we know what the panel renders.
- **Validation:** lat ±90 and lon ±180, finite, else 422. MapLibre sends valid values, so this only guards the API.
- **Upstream:** Nominatim reverse at town or borough level (zoom 12), English names, generic client name with no personal details.
- **Sea or no place:** a 200 with no place, cached like any answer.
- **Nominatim down:** timeout is 504, other upstream errors are 502, neither cached, both logged. The panel can then say the lookup is unavailable, not just show `—`.
- **Cache:** answers already fetched are kept in memory, so clicking near the same place again doesn't ask Nominatim. No prefetching. Keyed on coordinates rounded to about 100 m, fine enough not to mix up neighbouring towns, last 1,000 kept, no expiry.
- **Throttle:** at most one upstream request per second for the whole server. A request still queued when its time runs out fails as a timeout.
- **Timeout:** about 3 s.
- **Rate limiting our own endpoint:** out of scope.
- **Live-source pattern:** built for Nominatim only. Sky and fares decide later whether to share it.
- **Click:** map-level, selects the point. A new click replaces it; close or Escape clears it.
- **Stale answers:** a new click cancels the request in flight.
- **Marker:** a plain marker on the selected point. No pulse yet.
- **Header:** country as kicker, place name, region, coordinates, close button. "Spot NN / NN" is dropped with saved spots. Styling is a first pass.
- **States:** loading, loaded, no place (coordinates and `—`), lookup unavailable.
- **Source line:** "© OpenStreetMap contributors" with an ODbL link, marked as live - similar to sources listed on the Legend component.

## Commits

1. This plan.
2. API endpoint: Nominatim client, cache, throttle, timeout, error mapping. Tests: validation, a hit, a cache hit, sea, timeout, upstream error, throttle, a smoke test on a recorded response.
3. SpotPanel: click opens it with a marker, close and Escape clear it, the header shows the API's answer. Tests through the app: open, replace, close, Escape, a cancelled stale request, no place, lookup unavailable.

## Deviations and findings

- **Validation:** Fastify's schema lets `Infinity` and numbers too big for a double (`1e400`) through, range checks included, so the route rejects non-finite values itself.
