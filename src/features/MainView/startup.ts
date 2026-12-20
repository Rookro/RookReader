import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import type { AppStore } from "../../store/store";
import type { AppSettings } from "../../types/AppSettings";
import { restoreLastBook } from "../BookReader/slice";

/**
 * Starts looking up the most recently read book, in the main window only.
 *
 * Called alongside reading the settings, before they are known: the lookup only reads, and
 * having its answer before the first render lets the book start opening before React
 * renders. A failure is handled where the answer is used, by `restoreLastBook`.
 *
 * @param windowLabel - The label of the window this code runs in.
 * @returns The lookup, or undefined outside the main window.
 */
export function lookUpLastBook(windowLabel: string): Promise<BookWithState | null> | undefined {
  if (windowLabel !== "main") {
    return undefined;
  }
  const lookup = api.getLatestReadBook();
  // Handled by `restoreLastBook`; this keeps a failure from being reported as unhandled
  // while the settings are still being read.
  lookup.catch(() => {});
  return lookup;
}

/**
 * The longest the first render waits for the last-book lookup. The lookup normally answers
 * within a few milliseconds; past this, the restore continues after the render instead.
 */
export const LAST_BOOK_WAIT_MS = 100;

/**
 * Waits, before the first render, for the lookup {@link lookUpLastBook} started.
 *
 * With its answer in hand, the restore sends its open before the first render takes the
 * thread. It does not wait when nothing will be restored, nor past {@link LAST_BOOK_WAIT_MS},
 * nor after a failure, so the render is never held back by the lookup.
 *
 * @param lastBook - The lookup, or undefined outside the main window.
 * @param settings - The settings just read.
 * @returns A promise that resolves when the render may start.
 */
export async function waitForLastBook(
  lastBook: Promise<BookWithState | null> | undefined,
  settings: AppSettings,
): Promise<void> {
  if (!lastBook || !settings.startup.restoreLastBook || !settings.history.recordReadingHistory) {
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, LAST_BOOK_WAIT_MS);
  });
  await Promise.race([lastBook.then(noop, noop), limit]);
  clearTimeout(timer);
}

const noop = () => {};

/**
 * Starts the main window's startup work that needs no component.
 *
 * Called right after the store is created and before the first render, so the last book
 * opens in the backend while React renders. The settings window runs the same entry point
 * and starts nothing.
 *
 * @param store - The window's store.
 * @param windowLabel - The label of the window this code runs in.
 * @param lastBook - The lookup {@link lookUpLastBook} started.
 */
export function startMainWindow(
  store: AppStore,
  windowLabel: string,
  lastBook: Promise<BookWithState | null> | undefined,
): void {
  if (windowLabel === "main") {
    void store.dispatch(restoreLastBook(lastBook));
  }
}
