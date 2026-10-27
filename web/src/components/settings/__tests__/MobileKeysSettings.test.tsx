// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MobileKeysSettings } from "../MobileKeysSettings";
import { DEFAULT_TOOLBAR_KEYS, MAX_TOOLBAR_KEYS } from "../../../lib/terminalToolbarKeys";

const KEY = "aoe-web-settings";

const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
const seed = (settings: Record<string, unknown>) => window.localStorage.setItem(KEY, JSON.stringify(settings));
const rowLabels = () =>
  within(screen.getByRole("list", { name: "Keys in the row" }))
    .getAllByRole("listitem")
    .map((li) => li.textContent?.split(/[↑↓×]/)[0]);
const addCustomButton = () => screen.getByRole("button", { name: "Add custom key" });
const chooseKey = (value: string) => fireEvent.change(screen.getByLabelText("Custom key"), { target: { value } });
const toggleMod = (name: string) => fireEvent.click(screen.getByRole("button", { name, exact: true }));

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("MobileKeysSettings", () => {
  it("edits the row: remove, reorder, add, and reset", () => {
    render(<MobileKeysSettings />);
    expect(rowLabels()).toEqual(["EscEscape", "TabTab", "CtrlCtrl", "PastePaste from clipboard", "ComposeCompose"]);
    expect(screen.getByLabelText("Move Escape up")).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByLabelText("Remove Paste from clipboard"));
    fireEvent.click(screen.getByLabelText("Move Compose up"));
    fireEvent.click(screen.getByLabelText("Add Enter"));
    expect(stored().mobileToolbarKeys).toEqual(["esc", "tab", "compose", "ctrl", "enter"]);

    fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));
    expect(stored().mobileToolbarKeys).toEqual(DEFAULT_TOOLBAR_KEYS);
  });

  it("offers the custom chord keys as options, so the row can add and drop them", () => {
    render(<MobileKeysSettings />);
    // The chords are catalog entries, not a hardcoded row: they start out unselected.
    expect(rowLabels()).not.toContain("\\nNew");
    for (const name of ["New", "Sessions", "Timeline"]) {
      expect(screen.getByLabelText(`Add ${name}`)).toBeTruthy();
    }

    fireEvent.click(screen.getByLabelText("Add New"));
    expect(rowLabels()).toContain("\\nNew");
    expect(stored().mobileToolbarKeys).toContain("chord-new");

    fireEvent.click(screen.getByLabelText("Remove New"));
    expect(rowLabels()).not.toContain("\\nNew");
    expect(stored().mobileToolbarKeys).not.toContain("chord-new");
  });

  it("builds a custom combo through the picker and adds it to the row", () => {
    render(<MobileKeysSettings />);
    toggleMod("Ctrl");
    toggleMod("Alt");
    chooseKey("u");
    expect(addCustomButton().textContent).toBe("+ ^⌥U");

    fireEvent.click(addCustomButton());
    expect(rowLabels()).toContain("^⌥UCtrl+Alt+U");
    expect(stored().mobileToolbarKeys).toContainEqual({ key: "u", mods: ["alt", "ctrl"] });

    fireEvent.click(screen.getByLabelText("Remove Ctrl+Alt+U"));
    expect(stored().mobileToolbarKeys).not.toContainEqual({ key: "u", mods: ["alt", "ctrl"] });
  });

  it("refuses combos with no terminal bytes and duplicates of keys already in the row", () => {
    seed({ mobileToolbarKeys: ["ctrl-c", "compose"] });
    render(<MobileKeysSettings />);
    // Shift with a digit is layout-dependent; no terminal key sends it.
    toggleMod("Shift");
    chooseKey("5");
    expect(addCustomButton()).toHaveProperty("disabled", true);

    // Ctrl+C rebuilds the catalog's ^C, which is already in the row.
    toggleMod("Shift");
    toggleMod("Ctrl");
    chooseKey("c");
    expect(addCustomButton()).toHaveProperty("disabled", true);

    // Ctrl+D sends different bytes, so it is addable.
    chooseKey("d");
    expect(addCustomButton()).toHaveProperty("disabled", false);
  });

  it("caps the row, and drops unknown ids, junk combos, and repeats", () => {
    seed({
      mobileToolbarKeys: [
        "esc",
        "bogus",
        "tab",
        { key: "u", mods: ["ctrl"] },
        "ctrl",
        { key: "f5" },
        { key: "5", mods: ["shift"] },
        { key: "bogus" },
        { key: "u", mods: ["bogus"] },
        "enter",
        "home",
        "end",
        "ctrl-c",
        "ctrl-o",
        "page-up",
        "page-down",
        "shift-tab",
        "backspace",
        "up",
        "down",
        "left",
        "right",
        "esc",
        "paste",
        "compose",
        "chord-new",
        "chord-sessions",
        "chord-timeline",
      ],
    });
    render(<MobileKeysSettings />);
    expect(rowLabels()).toHaveLength(MAX_TOOLBAR_KEYS);
    expect(rowLabels()).toContain("^UCtrl+U");
    expect(rowLabels()).toContain("F5F5");
    expect(screen.getByLabelText("Add New")).toHaveProperty("disabled", true);
  });

  it("toggles the arrow joystick", () => {
    render(<MobileKeysSettings />);
    const toggle = screen.getByRole("checkbox", { name: /Arrow joystick/ });
    expect(toggle).toHaveProperty("checked", true);
    fireEvent.click(toggle);
    expect(stored().showArrowJoystick).toBe(false);
  });
});
