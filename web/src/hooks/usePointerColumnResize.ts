import { useEffect, useRef, useState, type RefObject } from "react";
import { safeGetItem, safeSetItem } from "../lib/safeStorage";

export interface PointerColumnResizeOptions {
  /** localStorage key the settled width persists under. */
  storageKey: string;
  defaultWidth: number;
  /** Floor a persisted width must meet to load; live clamping lives in `proposeWidth`. */
  minWidth: number;
  /** Width for the current pointer x, or null to keep the current width (constraint unmet). */
  proposeWidth: (clientX: number, container: HTMLElement | null) => number | null;
  /** Runs once when a drag releases, with the settled width (persist plus terminal refit). */
  onRelease?: (width: number) => void;
  /** How far past its box the handle still claims a touch. */
  touchCaptureMargin?: number;
}

/** Pointer-driven column drag: one gesture path for mouse, touch, and pen.
 *  Touch hit-testing near scroll containers reassigns the point to the
 *  container, so the gesture is claimed at the document level against the
 *  handle's live rect rather than on the event target; a touch claimed this
 *  way must also cancel its touch events or the container scrolls instead. */
export function usePointerColumnResize({
  storageKey,
  defaultWidth,
  minWidth,
  proposeWidth,
  onRelease,
  touchCaptureMargin = 12,
}: PointerColumnResizeOptions) {
  const [width, setWidth] = useState(() => {
    const saved = safeGetItem(storageKey);
    if (saved) {
      const w = parseInt(saved, 10);
      if (w >= minWidth) return w;
    }
    return defaultWidth;
  });
  const widthRef = useRef(width);
  const handleRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const activePointerId = useRef<number | null>(null);
  const proposeRef = useRef(proposeWidth);
  const releaseRef = useRef(onRelease);
  const storageRef = useRef(storageKey);
  useEffect(() => {
    proposeRef.current = proposeWidth;
    releaseRef.current = onRelease;
    storageRef.current = storageKey;
  });

  useEffect(() => {
    const inZone = (e: PointerEvent) => {
      const el = handleRef.current;
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return false;
      const margin = e.pointerType === "touch" ? touchCaptureMargin : 0;
      return (
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom &&
        e.clientX >= rect.left - margin &&
        e.clientX <= rect.right + margin
      );
    };
    const onDown = (e: PointerEvent) => {
      if (dragging.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!inZone(e)) return;
      // Touch keeps the dispatcher from spending the gesture on compat mouse
      // events; mouse keeps them so the handle's double-click still works.
      if (e.pointerType === "touch") e.preventDefault();
      dragging.current = true;
      activePointerId.current = e.pointerId;
      // Capture keeps moves flowing here after the pointer leaves the handle.
      try {
        handleRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // The pointer can already be gone; the document listeners still drive the drag.
      }
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    };
    const onTouch = (e: TouchEvent) => {
      if (dragging.current) e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging.current || e.pointerId !== activePointerId.current) return;
      const proposed = proposeRef.current(e.clientX, containerRef.current);
      if (proposed == null) return;
      widthRef.current = proposed;
      setWidth(proposed);
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging.current || e.pointerId !== activePointerId.current) return;
      dragging.current = false;
      activePointerId.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      safeSetItem(storageRef.current, String(widthRef.current));
      releaseRef.current?.(widthRef.current);
    };
    // Capture phase: terminal-embedded handlers stop propagation before
    // bubble-phase listeners would see a drag start.
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("touchstart", onTouch, { passive: false });
    document.addEventListener("touchmove", onTouch, { passive: false });
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("touchmove", onTouch);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      // A mid-drag unmount detaches these before the up event lands; drop
      // the drag chrome so the cursor and selection stay usable.
      if (dragging.current) {
        dragging.current = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
    };
  }, [touchCaptureMargin]);

  return { width, handleRef: handleRef as RefObject<HTMLDivElement | null>, containerRef };
}
