// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CustomKeysSettings } from "../CustomKeysSettings";
import { DEFAULT_TOOLBAR_KEYS, MAX_TOOLBAR_KEYS } from "../../../lib/customToolbarKeys";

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

describe("CustomKeysSettings", () => {
  it("edits the row: remove, reorder, add, and reset", () => {
    render(<CustomKeysSettings />);
    expect(rowLabels()).toEqual(["EscEscape", "TabTab", "CtrlCtrl", "PastePaste from clipboard", "ComposeCompose"]);
    expect(screen.getByLabelText("Move Escape up")).toHaveProperty("disabled", true);

    fireEvent.click(screen.getByLabelText("Remove Paste from clipboard"));
    fireEvent.click(screen.getByLabelText("Move Compose up"));
    fireEvent.click(screen.getByLabelText("Add Enter"));
    expect(stored().mobileToolbarKeys).toEqual(["esc", "tab", "compose", "ctrl", "enter"]);

    fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));
    expect(stored().mobileToolbarKeys).toEqual(DEFAULT_TOOLBAR_KEYS);
  });

  it("offers the chord shortcuts as one-tap options, so the row can add and drop them", () => {
    render(<CustomKeysSettings />);
    for (const label of ["\\n", "\\l", "\\g"]) {
      expect(screen.getByLabelText(`Add ${label}`)).toBeTruthy();
    }

    fireEvent.click(screen.getByLabelText("Add \\n"));
    expect(rowLabels()).toContain("\\nChord n");
    expect(stored().mobileToolbarKeys).toContainEqual({ key: "n", mods: ["chord"] });

    fireEvent.click(screen.getByLabelText("Remove Chord n"));
    expect(rowLabels()).not.toContain("\\nChord n");
    expect(stored().mobileToolbarKeys).not.toContainEqual({ key: "n", mods: ["chord"] });
  });

  it("migrates a legacy catalog chord id to the equivalent picker combo", () => {
    seed({ mobileToolbarKeys: ["esc", "chord-new", "chord-timeline"] });
    render(<CustomKeysSettings />);
    expect(rowLabels()).toEqual(["EscEscape", "\\nChord n", "\\gChord g"]);
    // The migration normalizes on read; the next write persists it as combos.
    fireEvent.click(screen.getByLabelText("Remove Chord g"));
    expect(stored().mobileToolbarKeys).toEqual(["esc", { key: "n", mods: ["chord"] }]);
  });

  it("builds a custom combo through the picker and adds it to the row", () => {
    render(<CustomKeysSettings />);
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

  it("names a custom key with the optional label", () => {
    render(<CustomKeysSettings />);
    toggleMod("Ctrl");
    chooseKey("u");
    fireEvent.change(screen.getByLabelText("Custom key label"), { target: { value: "kill" } });
    expect(addCustomButton().textContent).toBe("+ kill");

    fireEvent.click(addCustomButton());
    expect(rowLabels()).toContain("killCtrl+U");
    expect(stored().mobileToolbarKeys).toContainEqual({ key: "u", mods: ["ctrl"], label: "kill" });
  });

  it("builds a backslash chord that excludes the real modifiers", () => {
    render(<CustomKeysSettings />);
    toggleMod("Ctrl");
    toggleMod("Backslash");
    expect(screen.getByRole("button", { name: "Ctrl", exact: true }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Backslash" }).getAttribute("aria-pressed")).toBe("true");

    chooseKey("r");
    expect(addCustomButton().textContent).toBe("+ \\r");
    fireEvent.click(addCustomButton());
    expect(rowLabels()).toContain("\\rChord r");
    expect(stored().mobileToolbarKeys).toContainEqual({ key: "r", mods: ["chord"] });

    // The chord prefixes a plain letter only.
    fireEvent.click(screen.getByLabelText("Remove Chord r"));
    chooseKey("up");
    expect(addCustomButton()).toHaveProperty("disabled", true);
  });

  it("refuses combos with no terminal bytes and duplicates of keys already in the row", () => {
    seed({ mobileToolbarKeys: ["ctrl-c", "compose"] });
    render(<CustomKeysSettings />);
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
        { key: "f6", label: "tools" },
        { key: "f7", label: 123 },
        { key: "5", mods: ["shift"] },
        { key: "bogus" },
        { key: "u", mods: ["bogus"] },
        { key: "r", mods: ["chord", "ctrl"] },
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
    render(<CustomKeysSettings />);
    expect(rowLabels()).toHaveLength(MAX_TOOLBAR_KEYS);
    expect(rowLabels()).toContain("^UCtrl+U");
    expect(rowLabels()).toContain("F5F5");
    // Labels survive when valid and trim away when blank or not a string.
    expect(rowLabels()).toContain("toolsF6");
    expect(rowLabels()).toContain("F7F7");
    // A chord mixed with Ctrl is not a terminal key.
    expect(rowLabels()).not.toContain("\\rChord r");
    expect(screen.getByLabelText("Add \\n")).toHaveProperty("disabled", true);
  });

  it("toggles the arrow joystick", () => {
    render(<CustomKeysSettings />);
    const toggle = screen.getByRole("checkbox", { name: /Arrow joystick/ });
    expect(toggle).toHaveProperty("checked", true);
    fireEvent.click(toggle);
    expect(stored().showArrowJoystick).toBe(false);
  });
});
