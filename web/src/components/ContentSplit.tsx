import { useEffect } from "react";

import { usePointerColumnResize } from "../hooks/usePointerColumnResize";

const SPLIT_STORAGE_KEY = "aoe-split-ratio";
const DEFAULT_DIFF_WIDTH = 380;
const MIN_TERMINAL_WIDTH = 400;
const MIN_DIFF_WIDTH = 280;

interface Props {
  left: React.ReactNode;
  right: React.ReactNode;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function ContentSplit({ left, right, collapsed, onToggleCollapse }: Props) {
  const {
    width: diffWidth,
    containerRef,
    handleRef,
  } = usePointerColumnResize({
    storageKey: SPLIT_STORAGE_KEY,
    defaultWidth: DEFAULT_DIFF_WIDTH,
    minWidth: MIN_DIFF_WIDTH,
    proposeWidth: (clientX, container) => {
      if (!container) return null;
      const rect = container.getBoundingClientRect();
      const newDiffWidth = rect.right - clientX;
      return newDiffWidth >= MIN_DIFF_WIDTH && rect.width - newDiffWidth >= MIN_TERMINAL_WIDTH ? newDiffWidth : null;
    },
    // The terminal refits its grid to the resized pane.
    onRelease: () => window.dispatchEvent(new Event("resize")),
  });
  // Publish the live width so the TopBar's right zone can size itself to match the panel column and extend the
  // divider up through the header, mirroring the sidebar.
  useEffect(() => {
    document.documentElement.style.setProperty("--aoe-right-panel-width", `${diffWidth}px`);
  }, [diffWidth]);

  // Re-fit terminal when collapsed state changes
  useEffect(() => {
    window.dispatchEvent(new Event("resize"));
  }, [collapsed]);

  return (
    <div ref={containerRef} className="flex-1 flex min-h-0 overflow-hidden relative">
      {/* Terminal pane */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">{left}</div>

      {!collapsed && (
        <>
          {/* Drag handle; the gesture is claimed at the document level (see
              usePointerColumnResize), so this box only sizes the touch zone
              and carries the painted strip clear of both panes' edges. */}
          <div
            ref={handleRef}
            data-testid="content-split-resize-handle"
            onDoubleClick={onToggleCollapse}
            className="hidden md:block group relative w-4 cursor-col-resize touch-none shrink-0"
          >
            <div className="absolute left-1.5 inset-y-0 w-1 group-hover:bg-brand-600/50 transition-colors duration-75" />
          </div>

          {/* Right pane (inline). */}
          <div style={{ width: diffWidth }} className="flex shrink-0 flex-col min-h-0 overflow-hidden">
            {right}
          </div>
        </>
      )}
    </div>
  );
}
