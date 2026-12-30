import { act, renderHook } from "@testing-library/react";
import type { GridImperativeAPI } from "react-window";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockBookWithState, createMockSeries } from "../../../test/factories";
import { createGridFocusStore } from "../components/GridFocusContext";
import type { GridItem } from "../utils/BookshelfUtils";
import {
  itemKey,
  pageTarget,
  shiftRangeEnd,
  useGridKeyboardNavigation,
} from "./useGridKeyboardNavigation";

describe("pageTarget", () => {
  it("moves by whole pages in the same column, stopping at the first and last rows", () => {
    expect(pageTarget(1, 1, 2, 3, 10)).toBe(7);
    expect(pageTarget(7, 1, 2, 3, 10)).toBe(9); // the last row is short
    expect(pageTarget(8, 1, 2, 3, 10)).toBe(9);
    expect(pageTarget(4, -1, 2, 3, 10)).toBe(1);
    expect(pageTarget(-1, 1, 2, 3, 10)).toBe(0);
  });
});

describe("itemKey", () => {
  it("tells books and series apart", () => {
    const book = createMockBookWithState({ id: 12 });
    expect(itemKey({ type: "book", data: book })).toBe("book:12");
    expect(
      itemKey({ type: "series", data: createMockSeries({ id: 3 }), books: [], matches: null }),
    ).toBe("series:3");
  });
});

describe("shiftRangeEnd", () => {
  const book = (id: number): GridItem => ({ type: "book", data: createMockBookWithState({ id }) });
  const series = (id: number): GridItem => ({
    type: "series",
    data: createMockSeries({ id }),
    books: [],
    matches: null,
  });

  it("returns the focused book, or skips series cards toward the anchor", () => {
    const items = [book(1), series(9), series(8), book(2)];
    expect(shiftRangeEnd(items, 3, 1)).toBe(2);
    expect(shiftRangeEnd(items, 2, 1)).toBe(1);
    expect(shiftRangeEnd(items, 1, 2)).toBe(2);
  });

  it("returns null with no anchor, an unlisted anchor, or no book toward it", () => {
    const items = [book(1), series(9), series(8), book(2)];
    expect(shiftRangeEnd(items, 1, null)).toBeNull();
    expect(shiftRangeEnd(items, 1, 7)).toBeNull();
    expect(shiftRangeEnd([series(9), book(2)], 0, null)).toBeNull();
  });
});

describe("useGridKeyboardNavigation", () => {
  const books = [1, 2, 3, 4, 5].map((id) => createMockBookWithState({ id }));
  const items: GridItem[] = [
    ...books.slice(0, 4).map((book) => ({ type: "book" as const, data: book })),
    { type: "series", data: createMockSeries({ id: 10 }), books: [books[4]], matches: null },
  ];
  const callbacks = {
    onOpenBook: vi.fn(),
    onEnterSeries: vi.fn(),
    onToggleBook: vi.fn(),
    onRangeToBook: vi.fn(),
    onEscape: vi.fn(() => false),
    onLeaveSeries: vi.fn(() => false),
    onShiftMove: vi.fn(),
    onSelectAll: vi.fn(),
    onDelete: vi.fn(),
    onOpenMenu: vi.fn(),
    onEndShiftRun: vi.fn(),
  };

  const container = document.createElement("div");

  /** A keydown on the grid container, as React would pass it. */
  const keyEvent = (key: string, init: KeyboardEventInit = {}, target: EventTarget = container) => {
    const nativeEvent = new KeyboardEvent("keydown", { key, ...init });
    return {
      key,
      ctrlKey: !!init.ctrlKey,
      shiftKey: !!init.shiftKey,
      altKey: !!init.altKey,
      metaKey: !!init.metaKey,
      repeat: !!init.repeat,
      target,
      currentTarget: container,
      nativeEvent,
      preventDefault: vi.fn(),
    } as unknown as React.KeyboardEvent;
  };

  const setup = (overrides: Partial<Parameters<typeof useGridKeyboardNavigation>[0]> = {}) => {
    const focus = overrides.focus ?? createGridFocusStore();
    return renderHook(
      (props) => ({
        ...useGridKeyboardNavigation(props),
        // The focus lives in the store; read it at assertion time.
        get focusedIndex() {
          return focus.getFocusedIndex();
        },
      }),
      {
        initialProps: {
          items,
          columnCount: 2,
          pageRows: 1,
          grid: null,
          focus,
          ...callbacks,
          ...overrides,
        },
      },
    );
  };

  const press = (
    result: ReturnType<typeof setup>["result"],
    key: string,
    init: KeyboardEventInit = {},
    target?: EventTarget,
  ) => {
    const e = keyEvent(key, init, target);
    act(() => {
      result.current.handleKeyDown(e);
    });
    return e;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Focus moving onto a cell outside the viewport must bring that cell into view
  it("scrolls the grid to the focused cell", () => {
    const scrollToCell = vi.fn();
    const { result } = setup({ grid: { scrollToCell } as unknown as GridImperativeAPI });

    press(result, "ArrowDown");
    press(result, "ArrowDown");
    expect(scrollToCell).toHaveBeenLastCalledWith({
      rowIndex: 1,
      columnIndex: 0,
      rowAlign: "smart",
      columnAlign: "smart",
    });

    press(result, "End");
    expect(scrollToCell).toHaveBeenLastCalledWith({
      rowIndex: 2,
      columnIndex: 0,
      rowAlign: "smart",
      columnAlign: "smart",
    });
  });

  it("starts with nothing focused", () => {
    const { result } = setup();
    expect(result.current.focusedIndex).toBe(-1);
  });

  it("moves the focus with the arrow keys, clamped to the grid", () => {
    const { result } = setup();

    press(result, "ArrowRight");
    expect(result.current.focusedIndex).toBe(0);
    press(result, "ArrowRight");
    expect(result.current.focusedIndex).toBe(1);
    press(result, "ArrowDown");
    expect(result.current.focusedIndex).toBe(3);
    press(result, "ArrowDown");
    expect(result.current.focusedIndex).toBe(4);
    press(result, "ArrowUp");
    expect(result.current.focusedIndex).toBe(2);
    press(result, "ArrowLeft");
    expect(result.current.focusedIndex).toBe(1);
    press(result, "ArrowUp");
    expect(result.current.focusedIndex).toBe(0);
    press(result, "ArrowLeft");
    expect(result.current.focusedIndex).toBe(0);
  });

  it("jumps to the ends with Home and End, and by pages with Page Up and Page Down", () => {
    const { result } = setup({ pageRows: 1 });

    press(result, "End");
    expect(result.current.focusedIndex).toBe(4);
    press(result, "Home");
    expect(result.current.focusedIndex).toBe(0);
    press(result, "PageDown");
    expect(result.current.focusedIndex).toBe(2);
    press(result, "PageUp");
    expect(result.current.focusedIndex).toBe(0);
  });

  it("Enter opens a book even while books are selected, and enters a series", () => {
    const { result } = setup();

    press(result, "ArrowRight");
    const enter = press(result, "Enter");
    expect(callbacks.onOpenBook).toHaveBeenCalledWith(books[0]);
    expect(enter.preventDefault).toHaveBeenCalled();

    press(result, "End");
    press(result, "Enter");
    expect(callbacks.onEnterSeries).toHaveBeenCalledWith(10);
  });

  it("Space toggles, Ctrl+Space and Ctrl+Enter toggle, nothing on a series", () => {
    const { result } = setup();

    press(result, "ArrowRight");
    press(result, " ");
    press(result, " ", { ctrlKey: true });
    press(result, "Enter", { ctrlKey: true });
    expect(callbacks.onToggleBook).toHaveBeenCalledTimes(3);
    expect(callbacks.onToggleBook).toHaveBeenCalledWith(books[0]);
    expect(callbacks.onOpenBook).not.toHaveBeenCalled();

    press(result, "End");
    const onSeries = press(result, " ");
    expect(callbacks.onToggleBook).toHaveBeenCalledTimes(3);
    expect(onSeries.preventDefault).toHaveBeenCalled();
  });

  it("Shift+Enter and Shift+Space call onRangeToBook", () => {
    const { result } = setup();

    press(result, "ArrowRight");
    press(result, "Enter", { shiftKey: true });
    press(result, " ", { shiftKey: true });
    expect(callbacks.onRangeToBook).toHaveBeenCalledTimes(2);
    expect(callbacks.onOpenBook).not.toHaveBeenCalled();
  });

  it("Shift+ArrowRight moves and reports the move; a plain key ends the run", () => {
    const { result } = setup();
    press(result, "ArrowRight"); // focus 0
    vi.clearAllMocks();

    const e = press(result, "ArrowRight", { shiftKey: true });
    expect(result.current.focusedIndex).toBe(1);
    expect(callbacks.onShiftMove).toHaveBeenCalledWith(0, 1);
    expect(callbacks.onEndShiftRun).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();

    press(result, "ArrowRight");
    expect(callbacks.onEndShiftRun).toHaveBeenCalledTimes(1);
    press(result, "X");
    expect(callbacks.onEndShiftRun).toHaveBeenCalledTimes(2);
  });

  it("the Shift moves report from -1 when nothing is focused", () => {
    const { result } = setup();
    press(result, "ArrowDown", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenCalledWith(-1, 0);
  });

  it("Shift with the arrows, Home, End, Page Up and Page Down moves like the plain keys", () => {
    const { result } = setup({ pageRows: 1 });
    press(result, "ArrowRight"); // focus 0
    press(result, "ArrowDown", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(0, 2);
    press(result, "ArrowLeft", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(2, 1);
    press(result, "ArrowUp", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(1, 0);
    press(result, "End", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(0, 4);
    press(result, "Home", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(4, 0);
    press(result, "PageDown", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(0, 2);
    press(result, "PageUp", { shiftKey: true });
    expect(callbacks.onShiftMove).toHaveBeenLastCalledWith(2, 0);
    expect(callbacks.onEndShiftRun).toHaveBeenCalledTimes(1); // the first plain ArrowRight
  });

  it("a held Shift+Arrow repeats; a held Ctrl+A, Delete or menu key acts once", () => {
    const { result } = setup();
    press(result, "ArrowRight");
    press(result, "ArrowRight", { shiftKey: true, repeat: true });
    press(result, "ArrowRight", { shiftKey: true, repeat: true });
    expect(callbacks.onShiftMove).toHaveBeenCalledTimes(2);

    for (const [key, init] of [
      ["a", { ctrlKey: true }],
      ["Delete", {}],
      ["ContextMenu", {}],
      ["F10", { shiftKey: true }],
    ] as const) {
      const e = press(result, key, { ...init, repeat: true });
      expect(e.preventDefault).toHaveBeenCalled();
    }
    expect(callbacks.onSelectAll).not.toHaveBeenCalled();
    expect(callbacks.onDelete).not.toHaveBeenCalled();
    expect(callbacks.onOpenMenu).not.toHaveBeenCalled();
  });

  it("Ctrl+A, Delete, ContextMenu and Shift+F10 call their callbacks with the focused index", () => {
    const { result } = setup();
    press(result, "End"); // the series card at 4
    press(result, "a", { ctrlKey: true });
    expect(callbacks.onSelectAll).toHaveBeenCalledTimes(1);
    press(result, "Delete");
    expect(callbacks.onDelete).toHaveBeenCalledWith(4);
    press(result, "ContextMenu");
    press(result, "F10", { shiftKey: true });
    expect(callbacks.onOpenMenu).toHaveBeenCalledTimes(2);
    expect(callbacks.onOpenMenu).toHaveBeenCalledWith(4);
  });

  it("Ctrl+A works with nothing focused; Delete and the menu key do not", () => {
    const { result } = setup();
    press(result, "a", { ctrlKey: true });
    expect(callbacks.onSelectAll).toHaveBeenCalledTimes(1);
    press(result, "Delete");
    press(result, "ContextMenu");
    expect(callbacks.onDelete).not.toHaveBeenCalled();
    expect(callbacks.onOpenMenu).not.toHaveBeenCalled();
  });

  it("Shift alone does not end the run", () => {
    const { result } = setup();
    press(result, "Shift", { shiftKey: true });
    expect(callbacks.onEndShiftRun).not.toHaveBeenCalled();
  });

  it("Esc and Backspace still work with no items", () => {
    const { result } = setup({ items: [] });

    press(result, "Escape");
    press(result, "Backspace");
    expect(callbacks.onEscape).toHaveBeenCalledOnce();
    expect(callbacks.onLeaveSeries).toHaveBeenCalledOnce();

    const arrow = press(result, "ArrowRight");
    expect(result.current.focusedIndex).toBe(-1);
    expect(arrow.preventDefault).toHaveBeenCalled();
  });

  it("Space on a series card and Backspace outside a series do nothing but are prevented", () => {
    const { result } = setup();
    press(result, "End");
    expect(press(result, " ").preventDefault).toHaveBeenCalled();
    expect(press(result, "Backspace").preventDefault).toHaveBeenCalled();
    expect(press(result, "ArrowLeft", { altKey: true }).preventDefault).toHaveBeenCalled();
  });

  it("Esc with nothing to do is not prevented; Esc that acts is", () => {
    const { result } = setup();
    expect(press(result, "Escape").preventDefault).not.toHaveBeenCalled();

    callbacks.onEscape.mockReturnValueOnce(true);
    expect(press(result, "Escape").preventDefault).toHaveBeenCalled();
  });

  it("a held Enter acts once; a held ArrowDown keeps moving", () => {
    const { result } = setup();
    press(result, "ArrowRight");

    const held = press(result, "Enter", { repeat: true });
    expect(callbacks.onOpenBook).not.toHaveBeenCalled();
    expect(held.preventDefault).toHaveBeenCalled();

    press(result, "ArrowDown", { repeat: true });
    press(result, "ArrowDown", { repeat: true });
    expect(result.current.focusedIndex).toBe(4);
  });

  it("keys during IME composition do nothing", () => {
    const { result } = setup();
    press(result, "ArrowRight", { isComposing: true });
    press(result, "Enter", { keyCode: 229 });
    expect(result.current.focusedIndex).toBe(-1);
    expect(callbacks.onOpenBook).not.toHaveBeenCalled();
  });

  it("ignores keys from inside the container", () => {
    const { result } = setup();
    const e = press(result, "ArrowRight", {}, document.createElement("button"));
    expect(result.current.focusedIndex).toBe(-1);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("keeps the focus at the same position when the list shrinks", () => {
    const focus = createGridFocusStore();
    const { result, rerender } = setup({ focus });

    press(result, "End");
    expect(result.current.focusedIndex).toBe(4);

    rerender({
      items: items.slice(0, 2),
      columnCount: 2,
      pageRows: 1,
      grid: null,
      focus,
      ...callbacks,
    });
    expect(result.current.focusedIndex).toBe(1);

    rerender({ items: [], columnCount: 2, pageRows: 1, grid: null, focus, ...callbacks });
    expect(result.current.focusedIndex).toBe(-1);
  });
});
