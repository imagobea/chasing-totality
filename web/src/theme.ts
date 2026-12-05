// Design tokens as JS, for MapLibre paint properties that can't read CSS variables

// Keys are the CSS variable names, values are written exactly as in tokens.css
export const theme = {
  "--color-bg": "#2a3245",
  "--color-surface": "rgba(36, 43, 60, 0.95)",
  "--color-surface-raised": "#2f3850",
  "--color-border": "#55617e",
  "--color-divider": "#3c4661",
  "--color-control-border": "#5e6a88",
  "--color-text": "#eef1f7",
  "--color-text-muted": "#b3bdd0",
  "--color-text-faint": "#aab4c8",
  "--color-accent": "#ffb547",
  "--color-on-accent": "#1e2433",
  // Duration ramp: <1, 1–2, 2–3, 3–4, 4–5, 5–6, 6–7, ≥7 min. Longest = lightest.
  "--color-path-fill-0": "#4b245b",
  "--color-path-fill-1": "#7e2260",
  "--color-path-fill-2": "#ad244d",
  "--color-path-fill-3": "#d13c29",
  "--color-path-fill-4": "#e66310",
  "--color-path-fill-5": "#f48d0a",
  "--color-path-fill-6": "#f8bc4c",
  "--color-path-fill-7": "#f9e99a",
  "--color-path-limit": "#ffc46b", // outer limit of totality only
  "--color-isoline": "#fff3dc", // inner isolines, drawn faint
  "--color-travel": "#8be4f2",
  "--color-advisory": "#ff8a8a",
  "--color-advisory-text": "#ffb3b3",
  "--color-advisory-caution": "#f2c879",
  "--color-status-ok": "#9be0ae",
  "--color-label-halo": "#2e3850",

  "--path-fill-opacity": "0.95",
  "--isoline-opacity": "0.35",
  "--isoline-width": "0.75px",
  "--path-limit-width": "1.25px",
  "--advisory-fill-opacity": "0.55",
  // Advisory hatches: stripe width and spacing, centre to centre. Dense for the whole place, sparse
  // for parts of it.
  "--advisory-hatch-whole-width": "2px",
  "--advisory-hatch-whole-spacing": "5px",
  "--advisory-hatch-parts-width": "1.5px",
  "--advisory-hatch-parts-spacing": "16px",
  "--advisory-outline-width": "1px",
  "--label-halo-width": "1.5",

  "--font-display": '"Michroma", sans-serif',
  "--font-body": '"JetBrains Mono", monospace',
  "--text-xs": "10px",
  "--text-sm": "12px",
  "--text-md": "16px",
  "--text-lg": "24px",
  "--text-xl": "40px",
  "--tracking-kicker": "0.2em",

  "--space-1": "4px",
  "--space-2": "8px",
  "--space-3": "12px",
  "--space-4": "16px",
  "--space-5": "20px",
  "--border-width": "1px",
  "--radius": "0",
  "--panel-corner": "10px",
  "--spot-panel-width": "320px",
  "--target-min": "44px",
} as const;

// Map labels use a font the OpenFreeMap glyph server has, not the CSS fonts
export const MAP_FONT = "Noto Sans Regular";

// MapLibre wants numbers where the CSS tokens carry units
export function toNumber(token: `${number}${string}`): number {
  return Number.parseFloat(token);
}
