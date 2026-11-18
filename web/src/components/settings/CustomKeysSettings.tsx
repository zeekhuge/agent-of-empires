import { useState, type ReactNode } from "react";

import { useWebSettings } from "../../hooks/useWebSettings";
import { TOOLBAR_KEY_CATALOG } from "../../lib/terminalToolbarKeys";
import {
  CHORD_QUICK_KEYS,
  CUSTOM_KEY_GROUPS,
  DEFAULT_TOOLBAR_KEYS,
  MAX_CUSTOM_KEY_LABEL,
  MAX_TOOLBAR_KEYS,
  customToolbarKeySpec,
  resolveToolbarKeySpec,
  toolbarEntryId,
  type ToolbarKeyEntry,
  type ToolbarModifier,
} from "../../lib/customToolbarKeys";

const MOD_TOGGLES: ReadonlyArray<{ mod: ToolbarModifier; label: string; name?: string }> = [
  { mod: "ctrl", label: "Ctrl" },
  { mod: "alt", label: "Alt" },
  { mod: "shift", label: "Shift" },
  { mod: "chord", label: "\\", name: "Backslash" },
];

function RowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="w-8 h-8 shrink-0 rounded-md font-mono text-sm text-text-secondary hover:bg-surface-700 cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
    >
      {children}
    </button>
  );
}

/** Editor for the mobile live terminal's key row and the arrow joystick toggle.
 *  Local customization on the `latest` branch: supersedes upstream's
 *  MobileKeysSettings with a picker for custom combos and chords. */
export function CustomKeysSettings() {
  const { settings, update } = useWebSettings();
  const keys = settings.mobileToolbarKeys;
  const setKeys = (next: ToolbarKeyEntry[]) => update({ mobileToolbarKeys: next });
  const [pickerMods, setPickerMods] = useState<ToolbarModifier[]>([]);
  const [pickerKey, setPickerKey] = useState("");
  const [pickerLabel, setPickerLabel] = useState("");
  const move = (from: number, to: number) => {
    const next = [...keys];
    const [id] = next.splice(from, 1);
    next.splice(to, 0, id!);
    setKeys(next);
  };
  const available = TOOLBAR_KEY_CATALOG.filter((spec) => !keys.includes(spec.id));
  // The REPL's backslash shortcuts, offered as one-tap chips instead of forcing the picker each time.
  const chordChips = CHORD_QUICK_KEYS.filter((q) => {
    const spec = customToolbarKeySpec({ key: q.key, mods: ["chord"] });
    return spec !== null && !keys.some((entry) => resolveToolbarKeySpec(entry).data === spec.data);
  });
  const full = keys.length >= MAX_TOOLBAR_KEYS;
  const pickerSpec = pickerKey
    ? customToolbarKeySpec({ key: pickerKey, mods: pickerMods, label: pickerLabel.trim() || undefined })
    : null;
  // The picker can rebuild combos the catalog already covers, like Ctrl+C; match on the bytes sent.
  const duplicate = pickerSpec !== null && keys.some((entry) => resolveToolbarKeySpec(entry).data === pickerSpec.data);
  const toggleMod = (mod: ToolbarModifier) =>
    setPickerMods((mods) => {
      if (mods.includes(mod)) return mods.filter((m) => m !== mod);
      // The backslash chord prefixes a plain letter, so it and the real modifiers exclude each other.
      const next: ToolbarModifier[] = mod === "chord" ? ["chord"] : [...mods.filter((m) => m !== "chord"), mod];
      return next.sort();
    });
  const addCustom = () => {
    if (!pickerSpec || duplicate || full) return;
    setKeys([...keys, { key: pickerKey, mods: pickerMods, label: pickerLabel.trim() || undefined }]);
    setPickerLabel("");
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="text-[13px] text-text-secondary">Mobile key row</div>
          <button
            type="button"
            onClick={() => setKeys([...DEFAULT_TOOLBAR_KEYS])}
            className="text-[12px] text-brand-500 hover:text-brand-400 cursor-pointer"
          >
            Reset to default
          </button>
        </div>
        <ol aria-label="Keys in the row" className="space-y-1">
          {keys.map((entry, i) => {
            const spec = resolveToolbarKeySpec(entry);
            return (
              <li
                key={toolbarEntryId(entry)}
                className="flex items-center gap-2 pl-2 rounded-md bg-surface-800 border border-surface-700"
              >
                <span className="w-14 shrink-0 font-mono text-sm text-text-primary">{spec.label}</span>
                <span className="flex-1 min-w-0 truncate text-[12px] text-text-muted">{spec.name}</span>
                <RowButton label={`Move ${spec.name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  {"↑"}
                </RowButton>
                <RowButton
                  label={`Move ${spec.name} down`}
                  disabled={i === keys.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  {"↓"}
                </RowButton>
                <RowButton label={`Remove ${spec.name}`} onClick={() => setKeys(keys.filter((k) => k !== entry))}>
                  {"×"}
                </RowButton>
              </li>
            );
          })}
        </ol>
        {(available.length > 0 || chordChips.length > 0) && (
          <div className="flex flex-wrap gap-1 mt-2">
            {available.map((spec) => (
              <button
                key={spec.id}
                type="button"
                aria-label={`Add ${spec.name}`}
                disabled={full}
                onClick={() => setKeys([...keys, spec.id])}
                className="h-8 px-2 rounded-md border border-surface-700 font-mono text-[12px] text-text-secondary hover:bg-surface-800 cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
              >
                + {spec.label}
              </button>
            ))}
            {chordChips.map((q) => (
              <button
                key={`chord-${q.key}`}
                type="button"
                aria-label={`Add ${q.label}`}
                disabled={full}
                onClick={() => setKeys([...keys, { key: q.key, mods: ["chord"] }])}
                className="h-8 px-2 rounded-md border border-surface-700 font-mono text-[12px] text-text-secondary hover:bg-surface-800 cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
              >
                + {q.label}
              </button>
            ))}
          </div>
        )}
        <div>
          <div className="text-[12px] text-text-muted mt-3 mb-1">Custom key</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {MOD_TOGGLES.map(({ mod, label, name }) => (
              <button
                key={mod}
                type="button"
                aria-pressed={pickerMods.includes(mod)}
                aria-label={name}
                onClick={() => toggleMod(mod)}
                className={`h-8 px-2 rounded-md border font-mono text-[12px] cursor-pointer transition-colors ${
                  pickerMods.includes(mod)
                    ? "border-brand-500/80 bg-brand-600/30 text-brand-400"
                    : "border-surface-700 text-text-secondary hover:bg-surface-800"
                }`}
              >
                {label}
              </button>
            ))}
            <select
              aria-label="Custom key"
              value={pickerKey}
              onChange={(e) => setPickerKey(e.target.value)}
              className="h-8 px-1.5 rounded-md border border-surface-700 bg-surface-800 font-mono text-[12px] text-text-primary cursor-pointer"
            >
              <option value="" disabled>
                Key…
              </option>
              {CUSTOM_KEY_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input
              aria-label="Custom key label"
              value={pickerLabel}
              maxLength={MAX_CUSTOM_KEY_LABEL}
              placeholder={pickerSpec ? pickerSpec.label : "Label"}
              onChange={(e) => setPickerLabel(e.target.value)}
              className="h-8 w-20 px-2 rounded-md border border-surface-700 bg-surface-800 font-mono text-[12px] text-text-primary placeholder:text-text-muted"
            />
            <button
              type="button"
              aria-label="Add custom key"
              disabled={!pickerSpec || duplicate || full}
              onClick={addCustom}
              className="h-8 px-2 rounded-md border border-surface-700 font-mono text-[12px] text-text-secondary hover:bg-surface-800 cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
            >
              + {pickerSpec ? pickerSpec.label : "Custom"}
            </button>
          </div>
          <p className="text-[11px] text-text-muted mt-1">
            {duplicate
              ? "That combination already has a key in the row."
              : pickerMods.includes("chord")
                ? "Backslash prefixes the letter, like the \\n chord; it excludes Ctrl, Alt and Shift."
                : "Ctrl, Alt and Shift combine with the chosen key; Alt prefixes Escape. The label is optional."}
          </p>
        </div>
        <p className="text-[11px] text-text-muted mt-1">
          Keys above the soft keyboard in the live terminal, left to right. The row scrolls once it overflows; up to{" "}
          {MAX_TOOLBAR_KEYS} keys.
        </p>
      </div>

      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <div>
          <div className="text-[13px] text-text-secondary">Arrow joystick on mobile</div>
          <p className="text-[11px] text-text-muted mt-1">
            Drag the pad above the keyboard button to send arrow keys; drag further to repeat faster.
          </p>
        </div>
        <input
          type="checkbox"
          checked={settings.showArrowJoystick}
          onChange={(e) => update({ showArrowJoystick: e.target.checked })}
          className="accent-brand-600 w-4 h-4 shrink-0"
        />
      </label>
    </div>
  );
}
