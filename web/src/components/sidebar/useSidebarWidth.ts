import { useEffect } from "react";
import { usePointerColumnResize } from "../../hooks/usePointerColumnResize";

const WIDTH_KEY = "aoe-sidebar-width";
const DEFAULT_WIDTH = 280;
const MIN_WIDTH = 200;
const MAX_WIDTH = 480;
/** The compact rail overrides, but does not overwrite, the dragged width. */
const COMPACT_WIDTH = 88;

/** Drag-resizable sidebar width, persisted on release and published as `--aoe-sidebar-width` for the TopBar. */
export function useSidebarWidth(compact: boolean) {
  const { width, handleRef } = usePointerColumnResize({
    storageKey: WIDTH_KEY,
    defaultWidth: DEFAULT_WIDTH,
    minWidth: MIN_WIDTH,
    proposeWidth: (clientX) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, clientX)),
  });
  const effectiveWidth = compact ? COMPACT_WIDTH : width;

  useEffect(() => {
    document.documentElement.style.setProperty("--aoe-sidebar-width", `${effectiveWidth}px`);
  }, [effectiveWidth]);

  return { effectiveWidth, handleRef };
}
