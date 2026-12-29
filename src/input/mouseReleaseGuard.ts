import { mouseButtonName } from "./combo";

const isSideButton = (e: MouseEvent): boolean => {
  const name = mouseButtonName(e.button);
  return name === "MouseBack" || name === "MouseForward";
};

/**
 * Tracks a handled MouseMiddle press, so both its `mouseup` and its `auxclick` are prevented, as
 * for the side buttons; on these the webview navigates back or forward, follows a link, pastes
 * (Linux) or starts autoscroll. The presses themselves are handled on `mousedown`, which calls
 * `clearHandledMiddle()` before it dispatches and `markHandledMiddle()` once a middle press is
 * handled, so the next press resets the mark.
 *
 * @returns The mark's controls and the `mouseup` / `auxclick` listeners, which accept events from
 *   an iframe's realm.
 */
export const createMouseReleaseGuard = (): {
  markHandledMiddle: () => void;
  clearHandledMiddle: () => void;
  onMouseUp: (e: MouseEvent) => void;
  onAuxClick: (e: MouseEvent) => void;
} => {
  let handledMiddle = false;
  const isHandledMiddle = (e: MouseEvent) =>
    handledMiddle && mouseButtonName(e.button) === "MouseMiddle";
  return {
    markHandledMiddle: () => {
      handledMiddle = true;
    },
    clearHandledMiddle: () => {
      handledMiddle = false;
    },
    // The mark stays, since the auxclick follows.
    onMouseUp: (e) => {
      if (isSideButton(e) || isHandledMiddle(e)) {
        e.preventDefault();
      }
    },
    onAuxClick: (e) => {
      if (isSideButton(e)) {
        e.preventDefault();
      } else if (isHandledMiddle(e)) {
        handledMiddle = false;
        e.preventDefault();
      }
    },
  };
};

const windowGuard = createMouseReleaseGuard();
let windowGuardHolders = 0;

/**
 * The top window's release guard, shared by the reader and the bookshelf: a press that switches
 * the view is released after the other view's listeners replace its own.
 */
export const windowMouseReleaseGuard = {
  markHandledMiddle: windowGuard.markHandledMiddle,
  clearHandledMiddle: windowGuard.clearHandledMiddle,
  /**
   * Keeps the guard's `mouseup` and `auxclick` listeners on `window` until every holder has
   * released them.
   *
   * @returns The release; calling it again does nothing.
   */
  hold: (): (() => void) => {
    if (windowGuardHolders++ === 0) {
      window.addEventListener("mouseup", windowGuard.onMouseUp);
      window.addEventListener("auxclick", windowGuard.onAuxClick);
    }
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      if (--windowGuardHolders === 0) {
        window.removeEventListener("mouseup", windowGuard.onMouseUp);
        window.removeEventListener("auxclick", windowGuard.onAuxClick);
      }
    };
  },
};
