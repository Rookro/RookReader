import { useCallback, useEffect, useState } from "react";
import { isModalOpen } from "../features/BookReader/input/guards";
import { useDragDropEvent } from "./useDragDropEvent";

/**
 * Tracks files dragged over the window and hands over the ones dropped.
 *
 * Drag and drop events are ignored while a modal (Dialog, Menu, or Popover) is open so drops
 * cannot pass through to the view behind it.
 *
 * @param onDrop - Called with the dropped paths.
 * @param enabled - Whether to listen at all. Defaults to `true`.
 * @returns Whether something is being dragged over the window.
 */
export const useWindowDrop = (onDrop: (paths: string[]) => void, enabled = true): boolean => {
  const [isDragging, setIsDragging] = useState(false);
  const handleDrag = useCallback(() => {
    if (isModalOpen(document)) {
      setIsDragging(false);
      return;
    }
    setIsDragging(true);
  }, []);
  const handleLeave = useCallback(() => setIsDragging(false), []);
  const handleDrop = useCallback(
    (paths: string[]) => {
      setIsDragging(false);
      if (isModalOpen(document)) {
        return;
      }
      onDrop(paths);
    },
    [onDrop],
  );
  useDragDropEvent({ onDrag: handleDrag, onDrop: handleDrop, onLeave: handleLeave, enabled });
  useEffect(() => {
    if (!enabled) {
      setIsDragging(false);
    }
  }, [enabled]);
  return enabled && isDragging;
};
