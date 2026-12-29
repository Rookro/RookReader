import { LIST_NAVIGATION_KEYS } from "../../../hooks/useListKeyboardNavigation";
import {
  type ActionSource,
  type Binding,
  findAction,
  findClickAction,
} from "../../../input/bindings";
import { type Combo, comboOf } from "../../../input/combo";
import {
  cannotTypeText,
  isBare,
  isComposing,
  isKeyActivatedTarget,
  isModalOpen,
  isTextEntryTarget,
  isTopDocumentRoot,
} from "../../../input/guards";
import type {
  FileNavigatorCommand,
  PageCommand,
  ReaderShortcutAction as ReaderAction,
  SidePaneAction,
} from "../../Shortcuts/shortcuts";
import { isInSidePane } from "../../SidePane/sidePaneDom";
import { revertPathInputOnLeave } from "./revertOnLeave";
import type { PointerPosition, ReaderActions, ReaderInput } from "./types";

// Actions that run again while their key is held down.
const REPEATABLE_ACTIONS: ReadonlySet<ReaderAction> = new Set<ReaderAction>([
  "pageLeft",
  "pageRight",
  "nextPage",
  "previousPage",
  "firstPage",
  "lastPage",
]);

/** The actions that do not depend on the active reader, keyed by their command. */
export type CommonActions = {
  [A in Exclude<
    ReaderAction | SidePaneAction,
    PageCommand | "toggleLoupe" | FileNavigatorCommand | "nextArea" | "previousArea"
  >]: (source: ActionSource) => void;
} & {
  /** Focuses the side pane, showing it if it is hidden. */
  enterPane: (source: ActionSource) => void;
  /** Moves the focus from the side pane back to the reader. */
  returnToReader: (source: ActionSource) => void;
};

/** What the dispatcher needs to know about the reader when an input arrives. */
export interface DispatchContext {
  /** Whether the reader view, not the bookshelf, is shown. */
  isReaderActive: boolean;
  /** Whether the window is full screen. */
  isFullscreen: boolean;
  /** The open book's reading direction, which decides what the left and right keys do. */
  direction: "ltr" | "rtl";
  /** The bindings of keys outside the side pane, of every mouse button and of clicks. */
  readerBindings: readonly Binding<ReaderAction>[];
  /** The bindings of keys in the side pane. */
  sidePaneBindings: readonly Binding<SidePaneAction>[];
  /** The reading area's horizontal extent, or null when none is registered; read only for clicks. */
  readingArea: () => { left: number; width: number } | null;
  /** The active reader, or null while none is registered (a book loading). */
  reader: ReaderActions | null;
  /** The actions that do not depend on the active reader. */
  common: CommonActions;
  /** The side pane's state. */
  sidePane: {
    /** Whether the panels are hidden; the tab strip stays shown. */
    isHidden: boolean;
    /** Whether a panel is open over the page, in full screen. */
    isOverlayOpen: boolean;
    /** Whether the keyboard is working in the side pane right now. */
    isKeyboardInPane: () => boolean;
    /** Refocuses the active panel after its focused element was lost. */
    recoverFocus: () => void;
    /** Whether the active panel runs a File Navigator command. */
    hasPanelCommand: (command: FileNavigatorCommand) => boolean;
    /** Runs a File Navigator command on the active panel. */
    runPanelCommand: (command: FileNavigatorCommand) => void;
  };
  /** Whether the target received its current focus from the keyboard. */
  isKeyboardFocused: (target: EventTarget | null) => boolean;
}

// A Record, so a new page command that is missing here fails to compile.
const PAGE_COMMANDS: Record<PageCommand, true> = {
  pageLeft: true,
  pageRight: true,
  nextPage: true,
  previousPage: true,
  firstPage: true,
  lastPage: true,
};

const isPageCommand = (action: ReaderAction): action is PageCommand => action in PAGE_COMMANDS;

const isFileNavigatorCommand = (action: SidePaneAction): action is FileNavigatorCommand =>
  action.startsWith("fileNavigator");

// Reader actions that may act from a text field outside the side pane, on a combo that cannot type.
const READER_FROM_TEXT_FIELDS: ReadonlySet<ReaderAction> = new Set<ReaderAction>([
  "openSettings",
  "toggleFullscreen",
  "nextArea",
  "previousArea",
]);

// Side-pane actions that may act from a side-pane text field, on a combo that cannot type.
const SIDE_PANE_FROM_TEXT_FIELDS: ReadonlySet<SidePaneAction> = new Set<SidePaneAction>([
  "openSettings",
  "toggleFullscreen",
  "returnToReader",
  "nextArea",
  "previousArea",
  "nextSidePanel",
  "previousSidePanel",
  "fileNavigatorParentFolder",
  "fileNavigatorHome",
  "fileNavigatorBack",
  "fileNavigatorForward",
  "fileNavigatorRefresh",
  "fileNavigatorFocusPath",
]);

// Side-pane actions that move focus away from a path box and must revert any unsaved edit first.
const SIDE_PANE_LEAVE_ACTIONS: ReadonlySet<SidePaneAction> = new Set<SidePaneAction>([
  "returnToReader",
  "nextArea",
  "previousArea",
  "nextSidePanel",
  "previousSidePanel",
  "toggleFullscreen",
]);

const runAction = (action: ReaderAction, input: ReaderInput, ctx: DispatchContext): void => {
  const { direction, reader, common } = ctx;
  const source = { byKeyboard: input.kind === "key" };
  if (action === "toggleLoupe") {
    if (input.kind === "button") {
      reader?.toggleLoupe?.({ clientX: input.event.clientX, clientY: input.event.clientY });
    } else if (input.kind === "click") {
      reader?.toggleLoupe?.(input.at);
    } else {
      reader?.toggleLoupe?.();
    }
    return;
  }
  if (action === "nextArea" || action === "previousArea") {
    if (input.kind === "key") {
      revertPathInputOnLeave(input.event.target);
    }
    // A mouse button never reaches the side pane's keys, so it leaves the pane from here.
    if (input.kind !== "key" && !ctx.sidePane.isHidden && isInSidePane(document.activeElement)) {
      common.returnToReader(source);
    } else {
      common.enterPane(source);
    }
    return;
  }
  if (!isPageCommand(action)) {
    // The box goes off the screen, and would open the unsubmitted path on the way.
    if (action === "toggleFullscreen" && input.kind === "key") {
      revertPathInputOnLeave(input.event.target);
    }
    common[action](source);
    return;
  }
  if (!reader) {
    return;
  }
  if (action === "firstPage" || action === "lastPage") {
    reader[action]();
    return;
  }
  // In right-to-left books the left side comes next.
  const forward =
    action === "nextPage" ||
    (action === "pageLeft" && direction === "rtl") ||
    (action === "pageRight" && direction === "ltr");
  if (forward) {
    reader.nextPage();
  } else {
    reader.previousPage();
  }
};

const dispatchSidePaneKey = (event: KeyboardEvent, combo: Combo, ctx: DispatchContext): boolean => {
  let action = findAction(combo, ctx.sidePaneBindings);
  // A File Navigator command acts only while that panel is the active, shown one.
  if (
    action &&
    isFileNavigatorCommand(action) &&
    (ctx.sidePane.isHidden || !ctx.sidePane.hasPanelCommand(action))
  ) {
    action = null;
  }
  if (!action) {
    // The focused element was lost: the key must not fall through to the page.
    if (
      isTopDocumentRoot(event.target) &&
      LIST_NAVIGATION_KEYS.has(event.key) &&
      !combo.ctrl &&
      !combo.alt &&
      !combo.meta
    ) {
      event.preventDefault();
      ctx.sidePane.recoverFocus();
      return true;
    }
    return false;
  }
  if (
    isTextEntryTarget(event.target) &&
    (!SIDE_PANE_FROM_TEXT_FIELDS.has(action) ||
      !cannotTypeText(combo, event) ||
      // A bare Esc in a field is left to the field, then to returnToReader.
      (isFileNavigatorCommand(action) && combo.key === "Escape" && isBare(combo)))
  ) {
    return false;
  }
  event.preventDefault();
  // No side-pane action runs again while its key is held.
  if (event.repeat) {
    return true;
  }
  if (SIDE_PANE_LEAVE_ACTIONS.has(action)) {
    revertPathInputOnLeave(event.target);
  }
  const source = { byKeyboard: true };
  if (isFileNavigatorCommand(action)) {
    ctx.sidePane.runPanelCommand(action);
  } else if (action === "nextArea" || action === "previousArea") {
    // The tab strip stays shown while the pane is hidden, and these keys enter the pane from there.
    if (ctx.sidePane.isHidden) {
      ctx.common.enterPane(source);
    } else {
      ctx.common.returnToReader(source);
    }
  } else {
    ctx.common[action](source);
  }
  return true;
};

/**
 * Runs the action bound to an input.
 *
 * Keys, mouse buttons and clicks are ignored outside the reader view, while a modal is open, when
 * a component already handled them, and (keys only) during IME composition. Bare `Space` and
 * `Enter` on a button or combobox reached with the keyboard, and bare `Enter` on a keyboard-focused
 * link, are left to the control. In full screen bare `Esc`, outside a text field, goes back from
 * the side pane, closing a panel over the page, or else leaves full screen, and a click only closes
 * such a panel. A key pressed in the side pane, or on the body while the keyboard is in the pane,
 * runs only the side pane's bindings; mouse buttons and clicks always run the reader's. A click is
 * looked up by the half of the reading area it lands in. From a text field only a combo that cannot
 * type acts, and only for the actions allowed there. The loupe yields where it cannot act (in a novel, or a
 * button outside the reading area). A handled key or button gets `preventDefault()`.
 *
 * @param input - The received input.
 * @param ctx - The reader's state when the input arrived.
 * @returns Whether the input was handled; for the wheel, whether the move went all the way.
 */
export const dispatchReaderInput = (input: ReaderInput, ctx: DispatchContext): boolean => {
  if (input.kind === "wheel") {
    if (!ctx.reader) {
      return false;
    }
    const move = input.direction > 0 ? ctx.reader.nextPage : ctx.reader.previousPage;
    return move({ steps: input.steps, crossBook: input.crossBook });
  }

  const { event } = input;
  if (!ctx.isReaderActive || event.defaultPrevented || isModalOpen(document)) {
    return false;
  }

  if (input.kind === "click") {
    // The click that closes the panel over the page is spent on that.
    if (ctx.sidePane.isOverlayOpen) {
      ctx.common.returnToReader({ byKeyboard: false });
      return true;
    }
    const combo: Combo = {
      key: input.button === "left" ? "MouseLeft" : "MouseRight",
      ctrl: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      meta: event.metaKey,
    };
    const action = findClickAction(
      combo,
      ctx.readerBindings,
      clickPosition(input.at, ctx.readingArea()),
    );
    if (!action || (action === "toggleLoupe" && !ctx.reader?.toggleLoupe)) {
      return false;
    }
    runAction(action, input, ctx);
    return true;
  }

  if (input.kind === "key" && isComposing(input.event)) {
    return false;
  }
  const combo = comboOf(event);
  if (!combo) {
    return false;
  }

  if (input.kind === "key") {
    const target = input.event.target;
    // A control reached with the keyboard takes its activation keys itself; after a pointer press
    // shortcuts act again.
    if (isBare(combo) && isKeyActivatedTarget(target, combo.key) && ctx.isKeyboardFocused(target)) {
      return false;
    }
    const inPane =
      isInSidePane(target) || (isTopDocumentRoot(target) && ctx.sidePane.isKeyboardInPane());
    // Fixed, and before every shortcut, so that there is always a way out of full screen.
    if (ctx.isFullscreen && combo.key === "Escape" && isBare(combo) && !isTextEntryTarget(target)) {
      event.preventDefault();
      if (!input.event.repeat) {
        const leave = ctx.sidePane.isOverlayOpen || inPane ? "returnToReader" : "toggleFullscreen";
        ctx.common[leave]({ byKeyboard: true });
      }
      return true;
    }
    if (inPane) {
      return dispatchSidePaneKey(input.event, combo, ctx);
    }
  }

  const action = findAction(combo, ctx.readerBindings);
  if (!action) {
    return false;
  }
  if (
    input.kind === "key" &&
    isTextEntryTarget(input.event.target) &&
    !(READER_FROM_TEXT_FIELDS.has(action) && cannotTypeText(combo, input.event))
  ) {
    return false;
  }
  if (
    action === "toggleLoupe" &&
    (!ctx.reader?.toggleLoupe || (input.kind === "button" && !input.inReadingArea))
  ) {
    return false;
  }
  event.preventDefault();
  if (input.kind === "key" && input.event.repeat && !REPEATABLE_ACTIONS.has(action)) {
    return true;
  }
  runAction(action, input, ctx);
  return true;
};

/**
 * Where a click landed across the reading area.
 *
 * @param at - The click's position in the top document's client coordinates.
 * @param area - The reading area's horizontal extent, or null when none is registered.
 * @returns The position as a fraction of the area's width, clamped to [0, 1], or null when the area
 *   is missing or has no width, or the position is not finite.
 */
export const clickPosition = (
  at: PointerPosition,
  area: { left: number; width: number } | null,
): number | null => {
  if (!area || area.width <= 0 || !Number.isFinite(at.clientX)) {
    return null;
  }
  return Math.min(1, Math.max(0, (at.clientX - area.left) / area.width));
};
