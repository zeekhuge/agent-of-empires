import { useCallback, useState } from "react";
import type { RefObject } from "react";
import { useLongPressDrag, type DragAxis } from "../hooks/useLongPressDrag";
import { bracketedPaste, readClipboardText } from "../lib/clipboard";
import { toastBus } from "../lib/toastBus";
import { invalidateRetainedImeContext } from "../lib/mobileKeyboardProxy";
import { StrokeIcon } from "./icons";

function execCommandPaste(): boolean {
  try {
    return document.execCommand("paste");
  } catch {
    return false;
  }
}

interface Props {
  sendData: (data: string) => void;
  keyboardOpen: boolean;
  ctrlActive: boolean;
  onCtrlToggle: () => void;
  /** The live view's hidden input element, which owns keyboard focus. */
  inputElRef: RefObject<HTMLTextAreaElement | null>;
}

const ARROW_UP = "\x1b[A";
const ARROW_DOWN = "\x1b[B";
const ARROW_LEFT = "\x1b[D";
const ARROW_RIGHT = "\x1b[C";

export function MobileTerminalToolbar({ sendData, keyboardOpen, ctrlActive, onCtrlToggle, inputElRef }: Props) {
  const [upAxis, setUpAxis] = useState<DragAxis>("vertical");
  const [downAxis, setDownAxis] = useState<DragAxis>("vertical");

  const haptic = useCallback(() => {
    navigator.vibrate?.(10);
  }, []);

  const refocusTerminal = useCallback(() => {
    // Only re-focus if the input already had focus (keyboard open);
    // a toolbar tap must not summon the keyboard on its own.
    if (keyboardOpen) inputElRef.current?.focus();
  }, [inputElRef, keyboardOpen]);

  // Every toolbar key reaches the PTY without a `beforeinput` on either hidden input, so the retained IME syllable
  // stops mirroring the line it shadowed.
  const sendOutOfBand = useCallback(
    (data: string) => {
      invalidateRetainedImeContext(inputElRef.current);
      sendData(data);
    },
    [sendData, inputElRef],
  );

  const send = useCallback(
    (data: string) => {
      haptic();
      sendOutOfBand(data);
      refocusTerminal();
    },
    [sendOutOfBand, refocusTerminal, haptic],
  );

  const upHandlers = useLongPressDrag({
    onRepeat: () => sendOutOfBand(ARROW_UP),
    onHorizontal: (dir) => sendOutOfBand(dir === "left" ? ARROW_LEFT : ARROW_RIGHT),
    onAxisChange: setUpAxis,
  });
  const downHandlers = useLongPressDrag({
    onRepeat: () => sendOutOfBand(ARROW_DOWN),
    onHorizontal: (dir) => sendOutOfBand(dir === "left" ? ARROW_LEFT : ARROW_RIGHT),
    onAxisChange: setDownAxis,
  });

  // Fixed min-width instead of `flex-1` so the strip can overflow
  // horizontally when the button count + min-widths exceed the mobile
  // viewport (no wrapping: each tap target keeps its full label).
  const btnBase =
    "flex-none flex items-center justify-center min-w-[3.5rem] h-11 px-2 rounded-md transition-colors duration-75 text-text-secondary select-none touch-manipulation relative active:bg-surface-700/50 active:scale-95";

  // Horizontally scrollable strip. `flex` + `flex-nowrap` (the default)
  // plus `overflow-x-auto` lets the user swipe sideways when the eight
  // buttons are wider than the viewport; the buttons themselves keep
  // their `flex-none` size rather than shrinking to fit. The strip
  // always renders, regardless of `coarse`, but `LiveTerminalView`
  // only mounts it under a coarse pointer, so desktop is unaffected.
  const strip =
    "shrink-0 flex items-center gap-1 px-2 py-1.5 bg-surface-850 border-t border-surface-700/20 overflow-x-auto";

  const arrowHint = (axis: DragAxis) =>
    axis !== "vertical" ? (
      <span
        aria-hidden="true"
        className="absolute bottom-0.5 left-1/2 -translate-x-1/2 font-mono text-[9px] text-brand-400"
      >
        ←→
      </span>
    ) : null;

  // Leader-chord buttons. Claude Code's REPL binds these as `\` followed
  // by a letter (a literal backslash byte 0x5C, then the letter byte), so
  // tapping "New" emits two bytes and Claude's input layer parses it as
  // the `\n` chord for the /new dialog. One tap fires both bytes; the
  // terminal sees the same sequence as a keyboard user pressing them
  // back-to-back. The label shows `\N` (uppercase = the SHIFT-bypassed
  // visual convention Claude Code uses for these chords).
  const leaderChord = (letter: string) => `\\${letter}`;

  return (
    <div
      className={strip}
      // Prevent toolbar taps from stealing focus away from the proxy input.
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" aria-label="Arrow up" className={btnBase} {...upHandlers}>
        <span className="font-mono text-sm">{"\u2191"}</span>
        {arrowHint(upAxis)}
      </button>
      <button type="button" aria-label="Arrow down" className={btnBase} {...downHandlers}>
        <span className="font-mono text-sm">{"\u2193"}</span>
        {arrowHint(downAxis)}
      </button>
      <button type="button" aria-label="Arrow left" className={btnBase} onClick={() => send(ARROW_LEFT)}>
        <span className="font-mono text-sm">{"\u2190"}</span>
      </button>
      <button type="button" aria-label="Arrow right" className={btnBase} onClick={() => send(ARROW_RIGHT)}>
        <span className="font-mono text-sm">{"\u2192"}</span>
      </button>
      <button type="button" aria-label="Enter" className={btnBase} onClick={() => send("\r")}>
        <span className="font-mono text-sm">{"\u23ce"}</span>
      </button>
      <button type="button" aria-label="Tab" className={btnBase} onClick={() => send("\t")}>
        <span className="font-mono text-xs">Tab</span>
      </button>
      <button type="button" aria-label="New" title="\\n" className={btnBase} onClick={() => send(leaderChord("n"))}>
        <span className="font-mono text-xs">{"\u005cn"}</span>
      </button>
      <button
        type="button"
        aria-label="Sessions"
        title="\\l"
        className={btnBase}
        onClick={() => send(leaderChord("l"))}
      >
        <span className="font-mono text-xs">{"\u005cl"}</span>
      </button>
      <button type="button" aria-label="Escape" className={btnBase} onClick={() => send("\x1b")}>
        <span className="font-mono text-sm">Esc</span>
      </button>
      <button
        type="button"
        aria-label="Timeline"
        title="\\g"
        className={btnBase}
        onClick={() => send(leaderChord("g"))}
      >
        <span className="font-mono text-xs">{"\u005cg"}</span>
      </button>
      <button
        type="button"
        aria-label="Ctrl"
        aria-pressed={ctrlActive}
        className={ctrlActive ? `${btnBase.replace("text-text-secondary", "text-brand-400")} bg-brand-600/20` : btnBase}
        onClick={() => {
          haptic();
          onCtrlToggle();
        }}
      >
        <span className="font-mono text-xs">Ctrl</span>
      </button>
      <button
        type="button"
        aria-label="Ctrl+C interrupt"
        className={btnBase}
        onClick={() => {
          send("\x03");
          if (ctrlActive) onCtrlToggle();
        }}
      >
        <span className="font-mono text-xs">^C</span>
      </button>
      <button
        type="button"
        aria-label="Paste from clipboard"
        className={btnBase}
        onClick={async () => {
          haptic();
          const t = toastBus.handler;
          if (!window.isSecureContext) {
            // No Clipboard API on a plain-HTTP origin.
            const active = document.activeElement;
            const editable = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
            if (keyboardOpen && editable && execCommandPaste()) return;
            t?.error("Paste needs HTTPS. Run `aoe serve --remote` for a Tailscale or Cloudflare HTTPS URL.");
            return;
          }
          const text = await readClipboardText();
          if (text) {
            sendOutOfBand(bracketedPaste(text));
            return;
          }
          t?.error("Couldn't read clipboard. Try copying again, or open this dashboard in Safari.");
        }}
      >
        <StrokeIcon size={14} strokeWidth="2" hidden>
          <rect x="9" y="2" width="6" height="4" rx="1" />
          <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2" />
        </StrokeIcon>
      </button>
    </div>
  );
}
