// Map settings shared by more than one layer

// Travel layers, airports and advisories, and the scale bar show only from this zoom in
export const TRAVEL_MINZOOM = 4;

// From this zoom in, the band edges look exact though they match NASA's limits only to within 2 km
// (decision 005)
export const EDGE_NOTE_MINZOOM = 10;

// How long a click waits before it selects its point, so a double-click can cancel it and zoom
// instead. Short enough not to feel slow.
export const SELECT_DELAY_MS = 250;
