// @vitest-environment jsdom
// Local customization: the picker-combo keys of MobileTerminalToolbar. The
// catalog's own coverage lives in the pristine MobileTerminalToolbar.test.tsx.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MobileTerminalToolbar } from "../MobileTerminalToolbar";
import { HOLD_REPEAT_DELAY_MS, HOLD_REPEAT_INTERVAL_MS } from "../../hooks/useHoldRepeat";
import { TOOLBAR_KEY_CATALOG } from "../../lib/terminalToolbarKeys";
import type { ToolbarKeyEntry } from "../../lib/customToolbarKeys";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as { isSecureContext?: boolean }).isSecureContext;
  delete (navigator as { clipboard?: unknown }).clipboard;
});

function renderToolbar(
  opts: {
    keys?: readonly ToolbarKeyEntry[];
    inputEl?: HTMLTextAreaElement | null;
    keyboardOpen?: boolean;
    compact?: boolean;
  } = {},
) {
  const sendData = vi.fn<(data: string) => boolean>(() => true);
  const sendPaste = vi.fn<(text: string, submit: boolean) => boolean>(() => true);
  const onCompose = vi.fn();
  const result = render(
    <MobileTerminalToolbar
      keys={opts.keys ?? TOOLBAR_KEY_CATALOG.map((k) => k.id)}
      sendData={sendData}
      sendPaste={sendPaste}
      onCompose={onCompose}
      inputElRef={{ current: opts.inputEl ?? null }}
      keyboardOpen={opts.keyboardOpen ?? false}
      compact={opts.compact ?? false}
      ctrlActive={false}
      onCtrlToggle={vi.fn()}
      onCtrlClear={vi.fn()}
    />,
  );
  return { ...result, sendData, sendPaste, onCompose };
}

describe("MobileTerminalToolbar custom keys", () => {
  it("appends Enter to a compact row of ids and combos alike", () => {
    const labels = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    renderToolbar({ keys: ["esc", { key: "f5" }], compact: true });
    expect(labels()).toEqual(["Escape", "F5", "Enter"]);
  });

  it("renders custom combos and sends the bytes a terminal key would send", () => {
    const { sendData } = renderToolbar({
      keys: [
        { key: "u", mods: ["ctrl"] },
        { key: "x", mods: ["alt"] },
        { key: "right", mods: ["ctrl"] },
        { key: "f5" },
      ],
    });
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Ctrl+U",
      "Alt+X",
      "Ctrl+Arrow right",
      "F5",
    ]);
    // Custom arrows share the catalog's rotated glyph.
    expect(screen.getByLabelText("Ctrl+Arrow right").querySelector("svg")).toBeTruthy();
    // The row becomes a horizontal scroll container once the keys overflow it.
    expect(document.querySelector("[data-terminal-toolbar]")?.className).toContain("overflow-x-auto");
    // Caps bottom out at a 52px tappable width; the row scrolls instead of shrinking thinner caps.
    expect(screen.getByLabelText("F5").className).toContain("min-w-13");

    fireEvent.click(screen.getByLabelText("Ctrl+U"));
    fireEvent.click(screen.getByLabelText("Alt+X"));
    fireEvent.click(screen.getByLabelText("F5"));
    expect(sendData.mock.calls).toEqual([["\x15"], ["\x1bx"], ["\x1b[15~"]]);
  });

  it("renders a backslash chord as one tap, and a label without changing the bytes", () => {
    const { sendData } = renderToolbar({
      keys: [
        { key: "r", mods: ["chord"] },
        { key: "u", mods: ["ctrl"], label: "kill" },
      ],
    });
    const chord = screen.getByLabelText("Chord r");
    expect(chord.textContent).toBe("\\r");
    const labeled = screen.getByLabelText("Ctrl+U");
    expect(labeled.textContent).toBe("kill");

    fireEvent.click(chord);
    fireEvent.click(labeled);
    expect(sendData.mock.calls).toEqual([["\\r"], ["\x15"]]);
  });

  it("repeats a held custom arrow like the catalog arrows", () => {
    vi.useFakeTimers();
    const { sendData } = renderToolbar({ keys: [{ key: "right", mods: ["ctrl"] }] });
    const right = screen.getByLabelText("Ctrl+Arrow right");
    fireEvent.pointerDown(right);
    act(() => vi.advanceTimersByTime(HOLD_REPEAT_DELAY_MS + 2 * HOLD_REPEAT_INTERVAL_MS));
    fireEvent.pointerUp(right);
    expect(sendData).toHaveBeenCalledTimes(3);
    expect(new Set(sendData.mock.calls.map(([d]) => d))).toEqual(new Set(["\x1b[1;5C"]));
  });
});
