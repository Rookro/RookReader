/** Saves the field's unsaved edit; returns true when there was one. */
export type CommitPendingEdit = () => boolean;

const registry = new WeakMap<HTMLElement, CommitPendingEdit>();

/**
 * Registers a field that saves on leaving; returns the unregister function.
 *
 * @param input - The focusable input element of the field.
 * @param commit - Commits the unsaved edit and reports whether there was one.
 * @returns Unregisters this callback if it is still the active registration for the element.
 */
export const registerPendingEdit = (
  input: HTMLElement,
  commit: CommitPendingEdit,
): (() => void) => {
  registry.set(input, commit);
  return () => {
    if (registry.get(input) === commit) {
      registry.delete(input);
    }
  };
};

/**
 * Runs the registered commit for the event target; false when none is registered.
 *
 * @param target - The keydown event target.
 * @returns Whether a pending edit was committed.
 */
export const commitPendingEdit = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return registry.get(target)?.() ?? false;
};
