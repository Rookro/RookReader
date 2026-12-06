import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import type { BookWithState } from "../../../domain/entities";
import {
  createMockBookshelfActions,
  createMockBookWithState,
  createMockSeries,
} from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfContextMenus, { type BookshelfContextMenusHandle } from "./BookshelfContextMenus";

describe("BookshelfContextMenus", () => {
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
    renderWithProviders(
      <BookshelfActionsContext.Provider value={actions}>
        <BookshelfContextMenus ref={ref} targetsOf={targetsOf} />
      </BookshelfActionsContext.Provider>,
    );
    const handle = () => {
      if (!ref.current) throw new Error("not mounted");
      return ref.current;
    };
    return { actions, handle, user: userEvent.setup() };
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
    expect(screen.getByText("Remove book")).toBeInTheDocument();
    await user.click(screen.getByText("Set tags"));
    expect(actions.openDialog).toHaveBeenCalledWith("set-tags", [book1], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
  });

  it("acts on every target the book stands for", async () => {
    const { actions, handle, user } = renderHost(() => ({
      books: [book1, book2],
      onSelection: true,
    }));
    act(() => handle().openBookMenu(book1, rightClick()));

    expect(screen.getByText("Remove books")).toBeInTheDocument();
    await user.click(screen.getByText("Remove books"));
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
});
