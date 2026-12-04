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

## Optional tooling

No MCP needed.
