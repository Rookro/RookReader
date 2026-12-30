import { error } from "@tauri-apps/plugin-log";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import type { BookWithState } from "../../../domain/entities";
import {
  createMockBookshelfActions,
  createMockBookWithState,
  createMockSeries,
} from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import { ErrorCode } from "../../../types/Error";
import type { GridOrigin } from "../hooks/useBookshelfDialogs";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfContextMenus, { type BookshelfContextMenusHandle } from "./BookshelfContextMenus";

describe("BookshelfContextMenus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const book1 = createMockBookWithState({ id: 1, displayName: "Book 1" });
  const book2 = createMockBookWithState({ id: 2, displayName: "Book 2" });
  const book3 = createMockBookWithState({ id: 3, displayName: "Book 3" });
  const series = createMockSeries({ id: 10, name: "Saga" });

  /** A right-click at (40, 50) whose default and propagation the opener stops. */
  const rightClick = () =>
    ({
      clientX: 40,
      clientY: 50,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }) as unknown as React.MouseEvent;

  const renderHost = (
    targetsOf: (book: BookWithState) => { books: BookWithState[]; onSelection: boolean } = (b) => ({
      books: [b],
      onSelection: false,
    }),
  ) => {
    const actions = createMockBookshelfActions();
    const ref = createRef<BookshelfContextMenusHandle>();
    const restoreFocus = vi.fn();
    const onOpenBook = vi.fn();
    const onOpenSeries = vi.fn();
    const utils = renderWithProviders(
      <BookshelfActionsContext.Provider value={actions}>
        <BookshelfContextMenus
          ref={ref}
          targetsOf={targetsOf}
          restoreFocus={restoreFocus}
          onOpenBook={onOpenBook}
          onOpenSeries={onOpenSeries}
        />
      </BookshelfActionsContext.Provider>,
    );
    const handle = () => {
      if (!ref.current) throw new Error("not mounted");
      return ref.current;
    };
    return {
      ...utils,
      actions,
      handle,
      restoreFocus,
      onOpenBook,
      onOpenSeries,
      user: userEvent.setup(),
    };
  };

  it("renders no menu before the first open", () => {
    renderHost();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("opens the book menu at the click on the book's targets", async () => {
    const { actions, handle, user } = renderHost();
    const e = rightClick();
    act(() => handle().openBookMenu(book1, e));

    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(screen.getByText("Remove from library")).toBeInTheDocument();
    await user.click(screen.getByText("Set tags"));
    expect(actions.openDialog).toHaveBeenCalledWith("set-tags", [book1], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
  });

  it("opens a book or a series, and closes", async () => {
    const { handle, user, onOpenBook, onOpenSeries, restoreFocus } = renderHost();
    act(() => handle().openBookMenu(book1, rightClick()));
    await user.click(screen.getByText("Open"));
    expect(onOpenBook).toHaveBeenCalledExactlyOnceWith(book1);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    act(() => handle().openSeriesMenu(series, rightClick()));
    await user.click(screen.getByText("Open"));
    expect(onOpenSeries).toHaveBeenCalledExactlyOnceWith(10);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(restoreFocus).not.toHaveBeenCalled();
  });

  it("shows a book's file, and gives the focus back to the card it was asked for by key", async () => {
    const { handle, user, restoreFocus } = renderHost();
    const origin: GridOrigin = { kind: "grid", key: "book:1", index: 0 };
    const target = { books: [book1], onSelection: false };
    act(() => handle().openBookMenuAt(target, document.createElement("div"), origin));
    await user.click(screen.getByText("Open file location"));
    expect(revealItemInDir).toHaveBeenCalledExactlyOnceWith(book1.filePath);
    expect(restoreFocus).toHaveBeenCalledExactlyOnceWith(origin);

    act(() => handle().openBookMenu(book1, rightClick()));
    await user.click(screen.getByText("Open file location"));
    expect(revealItemInDir).toHaveBeenCalledTimes(2);
    expect(restoreFocus).toHaveBeenCalledTimes(1);
  });

  it("acts on every target the book stands for", async () => {
    const { actions, handle, user } = renderHost(() => ({
      books: [book1, book2],
      onSelection: true,
    }));
    act(() => handle().openBookMenu(book1, rightClick()));

    expect(screen.getByText("Remove 2 books from library")).toBeInTheDocument();
    await user.click(screen.getByText("Remove 2 books from library"));
    expect(actions.openDialog).toHaveBeenCalledWith("delete-books", [book1, book2], {
      onSelection: true,
      origin: { kind: "pointer" },
    });
  });

  it("acts on the book opened last when a second opens before the first closes", async () => {
    const { actions, handle, user } = renderHost();
    act(() => handle().openBookMenu(book1, rightClick()));
    act(() => handle().openBookMenu(book3, rightClick()));

    await user.click(screen.getByText("Set tags"));
    expect(actions.openDialog).toHaveBeenCalledExactlyOnceWith("set-tags", [book3], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
  });

  it("keeps the series for its ungroup confirmation after the menu closes", async () => {
    vi.mocked(api.deleteSeries).mockResolvedValue(null);
    const { handle, user } = renderHost();
    act(() => handle().openSeriesMenu(series, rightClick()));

    await user.click(screen.getByText("Ungroup series"));
    expect(screen.getByText("Ungroup this series?")).toBeInTheDocument();
    expect(screen.getByText(/"Saga" will be ungrouped/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ungroup series/i }));
    expect(api.deleteSeries).toHaveBeenCalledWith(10);
  });

  /** A cell whose box starts at (120, 200) and ends at y 500. */
  const cell = () => {
    const element = document.createElement("div");
    element.getBoundingClientRect = () =>
      ({ left: 120, top: 200, right: 310, bottom: 500, width: 190, height: 300 }) as DOMRect;
    return element;
  };
  const origin: GridOrigin = { kind: "grid", key: "book:1", index: 3 };
  const menuPaper = () => screen.getByRole("menu").closest(".MuiPaper-root") as HTMLElement;

  it("opens a book menu at the cell's lower left corner and gives its dialogs the origin", async () => {
    const { actions, handle, user } = renderHost();
    act(() =>
      handle().openBookMenuAt({ books: [book1, book2], onSelection: true }, cell(), origin),
    );

    expect(menuPaper().style.left).toBe("120px");
    expect(menuPaper().style.top).toBe("500px");
    await user.click(screen.getByText("Remove 2 books from library"));
    expect(actions.openDialog).toHaveBeenCalledWith("delete-books", [book1, book2], {
      onSelection: true,
      origin,
    });
  });

  it("opens a series menu at the cell and gives the edit-order dialog the origin", async () => {
    const { actions, handle, user } = renderHost();
    act(() => handle().openSeriesMenuAt(series, cell(), { ...origin, key: "series:10" }));

    expect(menuPaper().style.left).toBe("120px");
    await user.click(screen.getByText("Edit Series Order"));
    expect(actions.openEditSeriesOrderDialog).toHaveBeenCalledWith(10, {
      ...origin,
      key: "series:10",
    });
  });

  it("Esc in a keyboard menu restores the focus to its origin; a right-click menu does not", async () => {
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().openBookMenuAt({ books: [book1], onSelection: false }, cell(), origin));
    await user.keyboard("{Escape}");
    expect(restoreFocus).toHaveBeenCalledExactlyOnceWith(origin);

    act(() => handle().openBookMenu(book1, rightClick()));
    await user.keyboard("{Escape}");
    expect(restoreFocus).toHaveBeenCalledTimes(1);
  });

  it("a keyboard menu closed by a click outside it also restores the focus", async () => {
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().openBookMenuAt({ books: [book1], onSelection: false }, cell(), origin));
    const backdrop = document.querySelector(".MuiBackdrop-root") as HTMLElement;
    await user.click(backdrop);
    expect(restoreFocus).toHaveBeenCalledExactlyOnceWith(origin);
  });

  it("an item of a keyboard menu leaves the focus to the dialog it opens", async () => {
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().openBookMenuAt({ books: [book1], onSelection: false }, cell(), origin));
    await user.click(screen.getByText("Set tags"));
    expect(restoreFocus).not.toHaveBeenCalled();
  });

  it("confirmUngroup asks without a menu; confirming ungroups and restores the focus", async () => {
    vi.mocked(api.deleteSeries).mockResolvedValue(null);
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().confirmUngroup(series, origin));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByText("Ungroup this series?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Ungroup series/i }));
    expect(api.deleteSeries).toHaveBeenCalledWith(10);
    expect(restoreFocus).toHaveBeenCalledExactlyOnceWith(origin);
  });

  it("a second click on Ungroup while the confirmation fades out ungroups once", async () => {
    vi.mocked(api.deleteSeries).mockResolvedValue(null);
    const { handle, restoreFocus } = renderHost();
    act(() => handle().confirmUngroup(series, origin));
    const confirm = screen.getByRole("button", { name: /Ungroup series/i });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(api.deleteSeries).toHaveBeenCalledTimes(1);
    expect(restoreFocus).toHaveBeenCalledTimes(1);
  });

  it("cancelling the ungroup changes nothing and restores the focus", async () => {
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().confirmUngroup(series, origin));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(api.deleteSeries).not.toHaveBeenCalled();
    expect(restoreFocus).toHaveBeenCalledExactlyOnceWith(origin);
  });

  it("an ungroup asked from a right-click menu does not restore the focus", async () => {
    const { handle, restoreFocus, user } = renderHost();
    act(() => handle().openSeriesMenu(series, rightClick()));
    await user.click(screen.getByText("Ungroup series"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(api.deleteSeries).not.toHaveBeenCalled();
    expect(restoreFocus).not.toHaveBeenCalled();
  });

  it("reports an ungroup failure", async () => {
    vi.mocked(api.deleteSeries).mockRejectedValue(new Error("Delete failed"));
    const { handle, store, user } = renderHost();
    act(() => handle().confirmUngroup(series, origin));
    await user.click(screen.getByRole("button", { name: /Ungroup series/i }));

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to remove series")),
    );
    expect(store.getState().errorNotification.pending).toEqual([
      { context: "series", code: ErrorCode.other },
    ]);
  });
});
