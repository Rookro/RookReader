const ignoredSyntheticKeyEvents = new WeakSet<KeyboardEvent>();

/**
 * Marks a synthetic `KeyboardEvent` so the keyboard-in-use trackers ignore it
 * (e.g. a synthetic Escape dispatched to detach a drag sensor when a dialog closes via the mouse).
 *
 * @param event - The synthetic keyboard event to ignore.
 */
export const markSyntheticKeyEvent = (event: KeyboardEvent): void => {
  ignoredSyntheticKeyEvents.add(event);
};

/**
 * Reports whether `event` was marked with {@link markSyntheticKeyEvent}.
 *
 * @param event - The keyboard event to check.
 * @returns `true` if the event should be ignored by keyboard-in-use trackers.
 */
export const isSyntheticKeyEvent = (event: KeyboardEvent): boolean =>
  ignoredSyntheticKeyEvents.has(event);
