# Advisory shapes at 1:10m (#125)

## Context

The advisories snapshot draws the UK's travel advice on Natural Earth's 1:50m shapes. They miss some coastal towns by up to about 5 km, which then get "No advisory data" in SpotPanel, and they put Ceuta and Melilla inside Morocco (#117's findings). This switches the snapshot to 1:10m shapes, simplified to keep its size in check.

## Decisions

- **Source:** Natural Earth admin-0 map units at 1:10m, same pinned release as now.
- **Simplification:** detail under about 1 km is dropped, and every shape is kept however small (Melilla is 7 points). Borders are simplified once for both neighbours, so no gaps or overlaps open between them. Coordinates stay at 3 decimals.
- **Tool:** mapshaper as a dev dependency, used only by the snapshot script, pinned to an exact version at least two weeks old (~~0.6.113, the one the comparison used~~ 0.8.5, see findings).
- **Left blank:** the UK's sovereign base areas in Cyprus (no advice for UK territory), the UN buffer zones and the Korean DMZ, and remote islets and reefs with no UK page.
- **Exceptions live in the script:** each matching exception carries its reason next to it, and the script no longer points to 082's table, which becomes history.
- **Script COVERAGE_ALIASES:** the page-text check becomes optional, for a part of a country whose page covers it without naming it.

## Out of scope

- The nearest-shape fallback for points just outside every shape
- Western Sahara and Laayoune, which follow Natural Earth's shapes

## Commits

1. This plan.
2. Matching exceptions in the script: each with its reason, the new coverage aliases, the optional text check, and no known-not-drawn list; 082's table marked as superseded. Tests: an alias without a check gets its page, a missing shape stops the run.
3. The script reads 1:10m shapes and simplifies them. Tests: a small shape survives, detail under the tolerance is dropped, a shared border stays shared.
4. The snapshot regenerated, with smoke tests: Ceuta or Melilla gets Spain's advice, a coastal town missed at 1:50m gets its country's.
5. Findings: sizes, misses left, shapes left blank.

## Verification

- Places on the 2027 path get the same states as before.
- The ~~5,929~~ 5,930-city check over S Europe, N Africa and the Middle East misses fewer cities than at 1:50m (~~223~~ 224 when recounted on the committed snapshot).
- Lighthouse before and after: the snapshot goes from about 590 KB to about 1.3 MB gzipped.

## Deviations and findings

- **mapshaper 0.8.5, not 0.6.113:** 0.6.113 brings 9 known vulnerabilities in its ZIP readers (adm-zip, fflate), fixed from 0.8.0. 0.8.5 is 16 days old and brings none, but pulls in about 180 packages against 0.6.113's 90, two of them optional native modules whose build scripts stay off. The script never reads ZIP files, so either would be safe in use; the clean audit decided it.
- **Size:** the snapshot grows from 1.78 MB to 4.22 MB, and from 590 KB to 1.33 MB gzipped.
- **Misses:** of the 5,930 cities in the check's area, 95 now fall outside every shape, down from 224. Ceuta and Melilla get Spain's advice, Gibraltar is drawn, and Vojvodina and Åland, blank at 1:50m, get their country's. Some coastal towns stay out, such as Bizerte.
- **2027 path:** Spain, Morocco, Western Sahara, Algeria, Tunisia, Libya, Egypt, Saudi Arabia, Yemen and Somalia keep the states they had.
- **Left blank:** 42 shapes have no UK page. They're the UK and Crown Dependencies, the UK's base areas in Cyprus, the UN buffer zones and the Korean DMZ, the US base at Guantanamo Bay, disputed or unclaimed land (Bir Tawil, Siachen Glacier, Southern Patagonian Ice Field), and remote islands and reefs.
- **FCDO renames:** since the last snapshot, the FCDO renamed four pages (Naoero, The Bahamas, Sint Maarten, Bonaire/Sint Eustatius/Saba). Only Bonaire's alias had to follow; the other three still match.
- **Lighthouse:** one run each on the production build, in an incognito window, before and after.

  | Metric                         | What it measures                                                      | Before  | After     |
  | ------------------------------ | --------------------------------------------------------------------- | ------- | --------- |
  | Performance                    | Overall score out of 100, from the five metrics below                 | 54      | 53        |
  | FCP (First Contentful Paint)   | When the first text or image appears                                  | 0.7 s   | 0.8 s     |
  | LCP (Largest Contentful Paint) | When the biggest element appears: here, the advisories licence credit | 2.1 s   | 2.9 s     |
  | TBT (Total Blocking Time)      | How long the page is too busy to react while it loads                 | 750 ms  | 1,020 ms  |
  | CLS (Cumulative Layout Shift)  | How much things jump around as the page loads (0 = nothing moves)     | 0.158   | 0.017     |
  | SI (Speed Index)               | How quickly the screen fills in                                       | 1.5 s   | 1.5 s     |
  | Advisories download            | The snapshot's compressed size                                        | 578 KiB | 1,305 KiB |
  | Longest main-thread task       | The longest single stretch of work that freezes the page              | 685 ms  | 900 ms    |
  - LCP is later because the credit only renders once the snapshot has loaded, and the download is more than twice as big.
  - TBT is longer from parsing 4.2 MB of JSON instead of 1.8 MB.
  - CLS improves for reasons unrelated to this change, which keeps the score flat.
  - Possible improvements, cheapest first: show the credit before the data arrives, since its text never changes; cache the snapshot for repeat visits, which Lighthouse already flags; simplify more, at a cost in accuracy.

- **Islands (code review):** first version of simplifying kept only each country's largest island, so Saba and 8 of Kiribati's islands lost their advice. Each island is now simplified on its own: Kiribati keeps 35 islands, the Marshall Islands 22, and the snapshot grows to 4.28 MB, 1.35 MB gzipped.
- **Towns worldwide:** of the 34,258 towns with over 15,000 people, 652 gain advice and 172 lose it, a net gain of 480.

## Optional tooling

No MCP needed.
