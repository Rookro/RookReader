/**
 * Data attribute marking an uncontrolled path input whose unsaved edit should revert to
 * `defaultValue` before a focus-leaving keyboard shortcut blurs it (so blur-to-submit becomes a
 * no-op).
 */
export const REVERT_ON_LEAVE_ATTR = "data-revert-on-leave";

/**
 * Reverts an uncontrolled path input marked with {@link REVERT_ON_LEAVE_ATTR} back to its
 * `defaultValue` before a focus-leaving keyboard shortcut triggers its blur-to-submit handler.
 *
 * @param target - The keydown event target.
 */
export const revertPathInputOnLeave = (target: EventTarget | null): void => {
  if (target instanceof HTMLInputElement && target.hasAttribute(REVERT_ON_LEAVE_ATTR)) {
    target.value = target.defaultValue;
  }
};
