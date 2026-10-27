export type ToolbarKeyId =
  | "esc"
  | "tab"
  | "shift-tab"
  | "ctrl"
  | "backspace"
  | "up"
  | "down"
  | "left"
  | "right"
  | "enter"
  | "ctrl-c"
  | "ctrl-o"
  | "page-up"
  | "page-down"
  | "home"
  | "end"
  | "paste"
  | "compose"
  | "chord-new"
  | "chord-sessions"
  | "chord-timeline";

export interface ToolbarKeySpec {
  id: ToolbarKeyId | `custom:${string}`;
  label: string;
  /** Accessible name. */
  name: string;
  /** Bytes for a plain key; Ctrl, Paste, and Compose act instead of sending. */
  data?: string;
  repeat?: boolean;
  /** Renders as the rotated arrow glyph instead of the label. */
  arrow?: "up" | "down" | "left" | "right";
}

/** Modifier toggles offered by the custom key picker; "chord" is the backslash prefix, exclusive with the rest. */
export type ToolbarModifier = "ctrl" | "alt" | "shift" | "chord";

/** A picker combo stored inline in the row, so removing the key deletes the definition. */
export interface CustomToolbarKey {
  /** One of the picker keys: a letter, digit, arrow, or f1 through f12. */
  key: string;
  /** Alphabetically ordered, duplicate-free subset of ctrl/alt/shift/chord; empty for a plain key. */
  mods: ToolbarModifier[];
  /** Optional keycap text; blank derives it from the combo. */
  label?: string;
}

/** A row entry: either a catalog id or a custom combo. */
export type ToolbarKeyEntry = ToolbarKeyId | CustomToolbarKey;

// Shift+Tab cycles Claude Code's mode and Ctrl+O expands its transcript.
export const TOOLBAR_KEY_CATALOG: readonly (ToolbarKeySpec & { id: ToolbarKeyId })[] = [
  { id: "esc", label: "Esc", name: "Escape", data: "\x1b" },
  { id: "tab", label: "Tab", name: "Tab", data: "\t" },
  { id: "shift-tab", label: "⇧Tab", name: "Shift+Tab", data: "\x1b[Z" },
  { id: "ctrl", label: "Ctrl", name: "Ctrl" },
  { id: "backspace", label: "⌫", name: "Backspace", data: "\x7f", repeat: true },
  // Arrows also live in the joystick; these keep them reachable with it hidden.
  { id: "up", label: "↑", name: "Arrow up", data: "\x1b[A", repeat: true, arrow: "up" },
  { id: "down", label: "↓", name: "Arrow down", data: "\x1b[B", repeat: true, arrow: "down" },
  { id: "left", label: "←", name: "Arrow left", data: "\x1b[D", repeat: true, arrow: "left" },
  { id: "right", label: "→", name: "Arrow right", data: "\x1b[C", repeat: true, arrow: "right" },
  { id: "enter", label: "⏎", name: "Enter", data: "\r" },
  { id: "ctrl-c", label: "^C", name: "Ctrl+C interrupt", data: "\x03" },
  { id: "ctrl-o", label: "^O", name: "Ctrl+O", data: "\x0f" },
  { id: "page-up", label: "PgUp", name: "Page up", data: "\x1b[5~", repeat: true },
  { id: "page-down", label: "PgDn", name: "Page down", data: "\x1b[6~", repeat: true },
  { id: "home", label: "Home", name: "Home", data: "\x1b[H" },
  { id: "end", label: "End", name: "End", data: "\x1b[F" },
  { id: "paste", label: "Paste", name: "Paste from clipboard" },
  { id: "compose", label: "Compose", name: "Compose" },
  // Claude Code's REPL binds a backslash followed by a letter as a shortcut, so one tap sends both bytes.
  { id: "chord-new", label: "\\n", name: "New", data: "\\n" },
  { id: "chord-sessions", label: "\\l", name: "Sessions", data: "\\l" },
  { id: "chord-timeline", label: "\\g", name: "Timeline", data: "\\g" },
];

export const DEFAULT_TOOLBAR_KEYS: readonly ToolbarKeyId[] = ["esc", "tab", "ctrl", "paste", "compose"];

/** The row scrolls horizontally once it overflows; the cap bounds a hand-edited settings payload. */
export const MAX_TOOLBAR_KEYS = 20;

/** Keycaps and the settings list stay narrow, so custom labels are short. */
export const MAX_CUSTOM_KEY_LABEL = 6;

const SPECS = new Map<string, ToolbarKeySpec>(TOOLBAR_KEY_CATALOG.map((spec) => [spec.id, spec]));

type RealModifier = Exclude<ToolbarModifier, "chord">;
const MOD_GLYPH: Record<RealModifier, string> = { ctrl: "^", alt: "⌥", shift: "⇧" };
const MOD_NAME: Record<RealModifier, string> = { ctrl: "Ctrl", alt: "Alt", shift: "Shift" };
const MOD_NAME_ORDER: readonly RealModifier[] = ["ctrl", "alt", "shift"];
const ARROW_KEYS = ["up", "down", "left", "right"] as const;
type ArrowKey = (typeof ARROW_KEYS)[number];
const ARROW_FINAL: Record<ArrowKey, string> = { up: "A", down: "B", right: "C", left: "D" };
const ARROW_GLYPH: Record<ArrowKey, string> = { up: "↑", down: "↓", right: "→", left: "←" };
type FKey = "f1" | "f2" | "f3" | "f4" | "f5" | "f6" | "f7" | "f8" | "f9" | "f10" | "f11" | "f12";
// xterm sends f1-f4 through SS3 (CSI 1;m P-S when modified) and f5-f12 as CSI n [;m] ~.
const F_FINAL: Partial<Record<FKey, "P" | "Q" | "R" | "S">> = { f1: "P", f2: "Q", f3: "R", f4: "S" };
const F_CSI_NUMBER: Partial<Record<FKey, number>> = {
  f5: 15,
  f6: 17,
  f7: 18,
  f8: 19,
  f9: 20,
  f10: 21,
  f11: 23,
  f12: 24,
};
const F_KEYS: readonly FKey[] = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"];

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const DIGITS = "0123456789".split("");
const PICKER_KEYS = new Set<string>([...LETTERS, ...DIGITS, ...ARROW_KEYS, ...F_KEYS]);

const isPickerKey = (key: unknown): key is string => typeof key === "string" && PICKER_KEYS.has(key);
const isArrowKey = (key: string): key is ArrowKey => (ARROW_KEYS as readonly string[]).includes(key);
const isFKey = (key: string): key is FKey => (F_KEYS as readonly string[]).includes(key);

/** Options for the picker's key dropdown. */
export const CUSTOM_KEY_GROUPS: ReadonlyArray<{
  label: string;
  options: ReadonlyArray<{ key: string; label: string }>;
}> = [
  { label: "Letters", options: LETTERS.map((key) => ({ key, label: key })) },
  { label: "Digits", options: DIGITS.map((key) => ({ key, label: key })) },
  { label: "Arrows", options: ARROW_KEYS.map((key) => ({ key, label: ARROW_GLYPH[key] })) },
  { label: "Function keys", options: F_KEYS.map((key) => ({ key, label: key.toUpperCase() })) },
];

function canonicalMods(value: unknown): ToolbarModifier[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const mods = new Set<ToolbarModifier>();
  for (const mod of value) {
    if (mod !== "ctrl" && mod !== "alt" && mod !== "shift" && mod !== "chord") return null;
    mods.add(mod);
  }
  return [...mods].sort();
}

function customLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, MAX_CUSTOM_KEY_LABEL);
  return trimmed.length > 0 ? trimmed : undefined;
}

function isCustomToolbarKey(value: unknown): value is CustomToolbarKey {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { key, mods } = value as { key?: unknown; mods?: unknown };
  return isPickerKey(key) && canonicalMods(mods) !== null;
}

/**
 * The spec a picker combo resolves to, or null when no terminal key sends it:
 * Shift with a digit is layout-dependent, and Ctrl with a digit has no portable mapping.
 */
export function customToolbarKeySpec(def: CustomToolbarKey): ToolbarKeySpec | null {
  if (!isPickerKey(def.key)) return null;
  const mods = canonicalMods(def.mods);
  if (!mods) return null;
  const { key } = def;
  const ctrl = mods.includes("ctrl");
  const alt = mods.includes("alt");
  const shift = mods.includes("shift");
  const id = `custom:${[...mods, key].join("+")}` as `custom:${string}`;
  if (mods.includes("chord")) {
    // The REPL binds a backslash followed by a plain letter, so the chord excludes real modifiers and other keys.
    if (ctrl || alt || shift || !LETTERS.includes(key)) return null;
    return {
      id,
      label: customLabel(def.label) ?? `\\${key}`,
      name: `Chord ${key}`,
      data: `\\${key}`,
    };
  }
  // xterm's modifier parameter: 1 plus 1 for Shift, 2 for Alt, 4 for Ctrl.
  const m = 1 + (shift ? 1 : 0) + (alt ? 2 : 0) + (ctrl ? 4 : 0);
  const esc = (bytes: string) => (alt ? `\x1b${bytes}` : bytes);
  let data: string;
  let glyph: string;
  let keyName: string;
  let arrow: ToolbarKeySpec["arrow"];
  let repeat = false;
  if (LETTERS.includes(key)) {
    // Ctrl maps a letter onto its control byte and ignores Shift, like every real keyboard.
    data = ctrl ? esc(String.fromCharCode(key.charCodeAt(0) & 0x1f)) : shift ? esc(key.toUpperCase()) : esc(key);
    glyph = ctrl || shift ? key.toUpperCase() : key;
    keyName = key.toUpperCase();
  } else if (DIGITS.includes(key)) {
    if (ctrl || shift) return null;
    data = esc(key);
    glyph = key;
    keyName = key;
  } else if (isArrowKey(key)) {
    data = mods.length ? `\x1b[1;${m}${ARROW_FINAL[key]}` : `\x1b[${ARROW_FINAL[key]}`;
    glyph = ARROW_GLYPH[key];
    keyName = `Arrow ${key}`;
    arrow = key;
    repeat = true;
  } else if (isFKey(key)) {
    const final = F_FINAL[key];
    const csi = F_CSI_NUMBER[key];
    if (final !== undefined) {
      data = mods.length ? `\x1b[1;${m}${final}` : `\x1bO${final}`;
    } else if (csi !== undefined) {
      data = mods.length ? `\x1b[${csi};${m}~` : `\x1b[${csi}~`;
    } else {
      return null;
    }
    glyph = key.toUpperCase();
    keyName = glyph;
  } else {
    return null;
  }
  return {
    id,
    label:
      customLabel(def.label) ??
      MOD_NAME_ORDER.filter((mod) => mods.includes(mod))
        .map((mod) => MOD_GLYPH[mod])
        .join("") + glyph,
    name: [...MOD_NAME_ORDER.filter((mod) => mods.includes(mod)).map((mod) => MOD_NAME[mod]), keyName].join("+"),
    data,
    arrow,
    repeat: repeat || undefined,
  };
}

/** Catalog id or picker combo to its rendering spec; entries are validated by normalizeToolbarKeys. */
export function resolveToolbarKeySpec(entry: ToolbarKeyEntry): ToolbarKeySpec {
  return typeof entry === "string" ? SPECS.get(entry)! : customToolbarKeySpec(entry)!;
}

/** Stable React key for a row entry. */
export function toolbarEntryId(entry: ToolbarKeyEntry): string {
  if (typeof entry === "string") return entry;
  return customToolbarKeySpec(entry)?.id ?? `custom:${entry.key}`;
}

/** Known entries in stored order, without duplicates, capped; anything else prunes or resets to the default row. */
export function normalizeToolbarKeys(value: unknown): ToolbarKeyEntry[] {
  if (!Array.isArray(value)) return [...DEFAULT_TOOLBAR_KEYS];
  const seen = new Set<string>();
  const entries: ToolbarKeyEntry[] = [];
  for (const entry of value) {
    if (entries.length >= MAX_TOOLBAR_KEYS) break;
    if (typeof entry === "string") {
      if (SPECS.has(entry) && !seen.has(entry)) {
        seen.add(entry);
        entries.push(entry as ToolbarKeyId);
      }
      continue;
    }
    if (!isCustomToolbarKey(entry)) continue;
    const spec = customToolbarKeySpec(entry);
    if (!spec || seen.has(spec.id)) continue;
    seen.add(spec.id);
    entries.push({ key: entry.key, mods: canonicalMods(entry.mods)!, label: customLabel(entry.label) });
  }
  return entries;
}
