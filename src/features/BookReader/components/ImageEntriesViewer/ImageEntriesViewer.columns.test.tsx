import { error } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import { useElementSize } from "../../../../hooks/useElementSize";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { openBook } from "../../slice";
import ImageEntriesViewer from "./ImageEntriesViewer";

vi.mock("../../../../hooks/useElementSize");
vi.mock("../PagePicture", () => ({ default: () => null }));

type Range = { startIndex: number; stopIndex: number };
const list = vi.hoisted(() => ({
  scrollToRow: vi.fn(),
  report: (_visible: Range, _all: Range) => {},
}));
// A list that reports its rows when the test says so.
vi.mock("react-window", async () => {
  const { useState, useImperativeHandle } = await import("react");
  return {
    List: ({
      listRef,
      onRowsRendered,
      rowComponent: _rowComponent,
      rowProps: _rowProps,
      rowCount: _rowCount,
      rowHeight: _rowHeight,
      overscanCount: _overscanCount,
      defaultHeight: _defaultHeight,
      defaultScrollOffset: _defaultScrollOffset,
      ...rest
    }: {
      listRef: React.Ref<unknown>;
      onRowsRendered: (visible: Range, all: Range) => void;
      [prop: string]: unknown;
    }): ReactElement => {
      const [element, setElement] = useState<HTMLElement | null>(null);
      useImperativeHandle(listRef, () => ({ scrollToRow: list.scrollToRow, element }), [element]);
      list.report = onRowsRendered;
      return <div ref={setElement} {...rest} />;
    },
    useListCallbackRef: (initial: unknown) => useState(initial),
  };
});

const setColumns = (columns: number) =>
  vi.mocked(useElementSize).mockReturnValue({ width: 10 + 120 * columns, height: 740 });
const reportRows = (startIndex: number, stopIndex: number) =>
  act(() => list.report({ startIndex, stopIndex }, { startIndex, stopIndex }));

describe("ImageEntriesViewer's columns", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setColumns(2);
  });

  /** 300 pages open at `index`, in a list of 740 px: four rows of 185 px. */
  const renderAt = (index: number) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = Array.from({ length: 300 }, (_, i) => `${i}.jpg`);
    preloadedState.reader.index = index;
    const { rerender } = renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    const listbox = screen.getByRole("listbox");
    vi.spyOn(listbox, "clientHeight", "get").mockReturnValue(740);
    return {
      listbox,
      scrollTo: (scrollTop: number) => fireEvent.scroll(listbox, { target: { scrollTop } }),
      changeColumns: (columns: number) => {
        setColumns(columns);
        rerender(<ImageEntriesViewer />);
      },
    };
  };

  it("keeps the current page at its height when their number changes", () => {
    setColumns(3);
    const { listbox, scrollTo, changeColumns } = renderAt(130);
    // Page 130 is in row 43, the last of the four in view, 20 px below its place.
    scrollTo(40 * 185 - 20);

    changeColumns(2);
    // Row 65 now.
    expect(listbox.scrollTop).toBe(62 * 185 - 20);

    changeColumns(4);
    expect(listbox.scrollTop).toBe(29 * 185 - 20);
  });

  it("does not lose the place when fewer rows cut the offset", () => {
    const { listbox, scrollTo, changeColumns } = renderAt(290);
    scrollTo(143 * 185);

    // As the browser does while the list is laid out, before it tells of the scroll.
    listbox.scrollTop = 96 * 185;
    changeColumns(3);

    expect(listbox.scrollTop).toBe(94 * 185);
  });

  it("keeps the first page in view when the current one is not", () => {
    const { listbox, scrollTo, changeColumns } = renderAt(0);
    scrollTo(60 * 185 + 10);

    changeColumns(3);

    // Page 120 was the first, in row 60; it is in row 40 now.
    expect(listbox.scrollTop).toBe(40 * 185 + 10);
  });

  it("leaves a comic opened after a novel at its own page", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = Array.from({ length: 100 }, (_, i) => `Chapter ${i}`);
    const { store } = renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    reportRows(80, 95);
    list.scrollToRow.mockClear();
    vi.mocked(api.openBook).mockResolvedValueOnce({
      entries: Array.from({ length: 20 }, (_, i) => `${i}.jpg`),
      isDirectory: false,
      isNovel: false,
      hasPreviews: false,
      book: null,
      recordError: null,
      historyEpoch: 0,
    });

    await act(async () => {
      await store.dispatch(openBook({ path: "/books/b.zip", origin: null }));
    });

    // Only the current page is brought into view.
    for (const [target] of list.scrollToRow.mock.calls) {
      expect(target).toMatchObject({ align: "smart", index: 0 });
    }
    expect(error).not.toHaveBeenCalled();
  });

  it("counts pages, not rows, for the keyboard's active page", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = Array.from({ length: 300 }, (_, i) => `${i}.jpg`);
    preloadedState.reader.index = 127;
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    const listbox = screen.getByRole("listbox");
    act(() => listbox.focus());

    reportRows(60, 63);
    expect(listbox).toHaveAttribute("aria-activedescendant", `${listbox.id}-row-127`);
    reportRows(64, 67);
    expect(listbox).not.toHaveAttribute("aria-activedescendant");
  });
});
