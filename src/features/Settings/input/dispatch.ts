import { findAction } from "../../BookReader/input/bindings";
import { comboOf } from "../../BookReader/input/combo";
import { isComposing, isModalOpen } from "../../BookReader/input/guards";
import { SETTINGS_WINDOW_BINDINGS } from "./bindings";

/** What the settings window's key dispatcher needs when a key arrives. */
export interface SettingsKeyContext {
  /** Saves a pending edit in the focused field; true when there was one (Esc then does not close; Ctrl+Tab still switches). */
  commitPendingEdit: (target: EventTarget | null) => boolean;
  /** Actions triggered by the settings window's keys. */
  run: { stepTab: (step: 1 | -1) => void; close: () => void };
}

/**
 * Runs the settings window's binding for a key. Nothing acts while a modal is open, during IME
 * composition, or when a component already handled the key. A handled key gets `preventDefault()`,
 * and a held key acts once.
 *
 * @param event - The keydown event.
 * @param ctx - Pending-edit hook and actions.
 * @returns Whether the key was handled.
 */
export const dispatchSettingsWindowKey = (
  event: KeyboardEvent,
  ctx: SettingsKeyContext,
): boolean => {
  if (event.defaultPrevented || isComposing(event) || isModalOpen(document)) {
    return false;
  }
  const combo = comboOf(event);
  if (!combo) {
    return false;
  }
  const action = findAction(combo, SETTINGS_WINDOW_BINDINGS, { shiftFallback: false });
  if (!action) {
    return false;
  }
  event.preventDefault();
  if (event.repeat) {
    return true;
  }
  switch (action) {
    case "nextTab":
      ctx.commitPendingEdit(event.target);
      ctx.run.stepTab(1);
      break;
    case "previousTab":
      ctx.commitPendingEdit(event.target);
      ctx.run.stepTab(-1);
      break;
    case "closeNow":
      ctx.run.close();
      break;
    case "close":
      if (!ctx.commitPendingEdit(event.target)) {
        ctx.run.close();
      }
      break;
  }
  return true;
};
