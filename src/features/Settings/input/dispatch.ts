import type { SettingsWindowCommand } from "../../../types/AppSettings";
import { type Binding, findAction } from "../../BookReader/input/bindings";
import { type Combo, comboOf } from "../../BookReader/input/combo";
import {
  cannotTypeText,
  isButtonTarget,
  isComposing,
  isModalOpen,
} from "../../BookReader/input/guards";
import { isTypingTarget } from "../../Bookshelf/input/guards";

/** What the settings window's key dispatcher needs when a key arrives. */
export interface SettingsKeyContext {
  /** The settings window's bindings. */
  bindings: readonly Binding<SettingsWindowCommand>[];
  /** Saves a pending edit in the focused field; true when there was one (Esc then does not close; Ctrl+Tab still switches). */
  commitPendingEdit: (target: EventTarget | null) => boolean;
  /** Actions triggered by the settings window's keys. */
  run: { stepTab: (step: 1 | -1) => void; close: () => void };
}

const isBare = (combo: Combo): boolean => !combo.ctrl && !combo.alt && !combo.shift && !combo.meta;

const isCheckboxTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement && target.type === "checkbox";

/**
 * Runs the settings window's binding for a key. Nothing acts while a modal is open, during IME
 * composition, or when a component already handled the key. From a text field only a combo that
 * cannot type acts. Bare `Space` and `Enter` on a button or tab, and bare `Space` on a switch,
 * are left to it. A handled key gets `preventDefault()`,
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
  if (
    isBare(combo) &&
    ((combo.key === "Space" && isCheckboxTarget(event.target)) ||
      ((combo.key === "Space" || combo.key === "Enter") && isButtonTarget(event.target)))
  ) {
    return false;
  }
  const action = findAction(combo, ctx.bindings, { shiftFallback: false });
  if (!action) {
    return false;
  }
  if (isTypingTarget(event.target) && !cannotTypeText(combo, event)) {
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
