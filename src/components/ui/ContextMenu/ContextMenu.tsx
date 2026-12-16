import { Menu, type MenuProps, menuItemClasses } from "@mui/material";
import { useLayoutEffect, useRef, useState } from "react";
import {
  type RightClickTracker,
  trackRightClicks,
} from "../../../features/BookReader/input/rightClick";
import type { ContextMenuAnchor } from "./useContextMenuAnchor";

/** Why a context menu asked to close. */
export type ContextMenuCloseReason =
  | "backdropClick"
  | "escapeKeyDown"
  | "tabKeyDown"
  | "contextMenu";

/** Props for the ContextMenu component. */
export interface ContextMenuProps
  extends Omit<MenuProps, "open" | "anchorReference" | "anchorPosition" | "onClose"> {
  /** Where the menu was opened; null keeps it closed. */
  anchor: ContextMenuAnchor | null;
  /** Called with the reason when the menu should close. */
  onClose: (reason: ContextMenuCloseReason) => void;
}

/**
 * A MUI Menu positioned at its anchor. Right-clicking the open menu closes it; a menu opened
 * from the keyboard does not restore focus when it closes. While the keyboard is in use, the
 * focused item is highlighted.
 */
export default function ContextMenu({
  anchor,
  onClose,
  onKeyDown,
  sx,
  children,
  ...menuProps
}: ContextMenuProps) {
  // The opening whose menu has seen a keydown; a new anchor starts over.
  const [keyboardAnchor, setKeyboardAnchor] = useState<ContextMenuAnchor | null>(null);
  const keyboardInUse =
    anchor !== null && (anchor.fromKeyboard === true || keyboardAnchor === anchor);
  const rightClicksRef = useRef<RightClickTracker | null>(null);

  useLayoutEffect(() => {
    if (anchor === null) {
      return;
    }
    const tracker = trackRightClicks(window);
    rightClicksRef.current = tracker;
    return () => {
      tracker.detach();
      if (rightClicksRef.current === tracker) {
        rightClicksRef.current = null;
      }
    };
  }, [anchor]);

  return (
    <Menu
      open={anchor !== null}
      onClose={(_event, reason) => onClose(reason)}
      onKeyDown={(e) => {
        setKeyboardAnchor(anchor);
        onKeyDown?.(e);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        // WebKitGTK reports button 2 for Menu/Shift+F10 contextmenu events too, so close only
        // when the tracker saw an actual right-button press before this event.
        if (rightClicksRef.current?.isRightClick(e.nativeEvent)) {
          onClose("contextMenu");
        }
      }}
      anchorReference="anchorPosition"
      anchorPosition={anchor !== null ? { top: anchor.mouseY, left: anchor.mouseX } : undefined}
      slotProps={{ list: { dense: true } }}
      disableRestoreFocus={anchor?.fromKeyboard === true}
      // Pressing a key on the already-focused item fires no focus event, so MUI never re-checks
      // :focus-visible for it; highlight the focused item from :focus while the keyboard is in use.
      sx={[
        keyboardInUse && {
          [`& .${menuItemClasses.root}:focus`]: { backgroundColor: "action.focus" },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...menuProps}
    >
      {children}
    </Menu>
  );
}
