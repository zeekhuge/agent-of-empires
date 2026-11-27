import { useMediaQuery } from "./useMediaQuery";
import { WIDE_LAYOUT_QUERY } from "../lib/layoutBreakpoints";

/** Wide viewports (at or above 1024px) show the side-by-side desktop shell;
 * narrower ones, tablets in portrait included, get the single-pane mobile shell. */
export function useIsWideViewport(): boolean {
  return useMediaQuery(WIDE_LAYOUT_QUERY, true);
}
