// Single source of truth for the shell's wide-vs-mobile boundary. Viewports at
// or above this width run the desktop side-by-side shell; narrower ones,
// tablets in portrait included, run the single-pane mobile shell where both
// sidebars are drawers. The `aoe-wide` / `max-aoe-wide` Tailwind variants
// declared in index.css must stay in sync with this value.

export const WIDE_LAYOUT_MIN_PX = 1024;
export const WIDE_LAYOUT_QUERY = "(min-width: 1024px)";
// The inverse, with the 0.02 gap so no width matches both queries at once.
export const NARROW_LAYOUT_QUERY = "(max-width: 1023.98px)";

/** One-off width reads (initial state, defaults) share the hook's rule. */
export const isWideLayoutViewport = () => typeof window !== "undefined" && window.innerWidth >= WIDE_LAYOUT_MIN_PX;
