/** The `web.hide_top_bar` boundary: the header's surface color as a thin
 *  strip, so the page still reads as boxed-in at the very top. Mounted
 *  always; index.css pairs on the app root's `aoe-top-bar-hidden` class to
 *  put either the strip or the header region on screen. Purely visual, so
 *  aria-hidden keeps it off the accessibility tree. The mode is stable per
 *  load (`/api/about` resolves before the shell renders), so the TopBar it
 *  replaces never remounts mid-run. The mobile drawers inset below the
 *  strip via the --aoe-top-chrome-height var index.css publishes. */
export function TopBoundaryStrip() {
  return (
    <div
      aria-hidden="true"
      data-testid="top-boundary-strip"
      className="h-(--aoe-top-chrome-height) shrink-0 bg-surface-850"
    />
  );
}
