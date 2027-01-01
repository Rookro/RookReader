import { useState } from "react";

/**
 * Starts a dialog's fields anew at each opening, before the dialog is painted. An effect would
 * show what was typed the last time for a frame.
 *
 * @param open - Whether the dialog is open.
 * @param reset - Sets the fields' first values. It runs while rendering, so it may only set state.
 */
export function useResetOnOpen(open: boolean, reset: () => void): void {
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) reset();
  }
}
