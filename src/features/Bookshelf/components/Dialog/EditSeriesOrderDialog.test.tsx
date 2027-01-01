import { error as logError } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { BookWithState } from "../../../../domain/entities";
import i18n from "../../../../i18n/config";
import { createMockBookWithState } from "../../../../test/factories";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../../test/utils";
import { BookshelfKeyboardProvider, useBookshelfKeyboard } from "../../BookshelfKeyboardContext";
import * as seriesSlice from "../../seriesSlice";
import { fetchBooksInSelectedCollection } from "../../slice";
import EditSeriesOrderDialog from "./EditSeriesOrderDialog";

/** Host component owning the dialog's open state and an opener button. */
function EditSeriesOrderHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open order
      </button>
      <EditSeriesOrderDialog open={open} seriesId={9} onClose={() => setOpen(false)} />
    </>
  );
}

/** Exposes `isKeyboardInUse` from `BookshelfKeyboardProvider` for assertions. */
function KeyboardProbe() {
  const { isKeyboardInUse } = useBookshelfKeyboard();
  return <span data-testid="keyboard-in-use">{String(isKeyboardInUse)}</span>;
}

// Mock the seriesSlice module to intercept thunk calls
vi.mock("../../seriesSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../seriesSlice")>();
  return {
    ...actual,
    updateSeriesOrdersThunk: vi.fn(() => ({ type: "mock/updateSeriesOrdersThunk" })),
  };
});

describe("EditSeriesOrderDialog", () => {
  const user = userEvent.setup();
  const volumes = [1, 2, 3, 4, 5].map((n) =>
    createMockBookWithState({ id: n, displayName: `Book ${n}`, seriesId: 9, seriesOrder: n }),
  );

  beforeEach(() => {
    vi.clearAllMocks();
    i18n.changeLanguage("en-US");
    // jsdom has no scrollIntoView, which dnd-kit's KeyboardSensor calls on pick-up.
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(api.getBooksBySeries).mockResolvedValue(volumes.slice(0, 3));
  });

  it("should render correctly when open including book details", async () => {
    vi.mocked(api.getBooksBySeries).mockResolvedValue([
      createMockBookWithState({
        id: 1,
        displayName: "Book 1",
        thumbnailPath: "path/to/thumb.jpg",
        seriesOrder: 1,
      }),
      createMockBookWithState({
        id: 2,
        displayName: "Book 2",
        thumbnailPath: null,
        seriesOrder: 2,
      }),
    ]);
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);

    expect(screen.getByText("Edit Series Order")).toBeInTheDocument();
    expect(await screen.findByText("Book 1")).toBeInTheDocument();
    expect(screen.getByText("# 1")).toBeInTheDocument();
    expect(screen.getByText("Book 2")).toBeInTheDocument();
    expect(screen.getByText("# 2")).toBeInTheDocument();

    const images = screen.getAllByRole("img");
    const thumb1 = images.find((img) => img.getAttribute("src") === "asset://path/to/thumb.jpg");
    expect(thumb1).toBeDefined();
  });

  it("should not render when closed", () => {
    renderWithProviders(<EditSeriesOrderDialog open={false} seriesId={9} onClose={vi.fn()} />);
    expect(screen.queryByText("Edit Series Order")).not.toBeInTheDocument();
  });

  it("should call onClose when cancel button is clicked", async () => {
    const handleClose = vi.fn();
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={handleClose} />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(handleClose).toHaveBeenCalled();
  });

  // Inside a collection only some volumes are on screen; renumbering those would collide
  it("lists the whole series, not only the volumes in the open collection", async () => {
    vi.mocked(api.getBooksBySeries).mockResolvedValue(volumes);
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.books = volumes.slice(3);

    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />, {
      preloadedState,
    });

    expect(await screen.findByText("Book 1")).toBeInTheDocument();
    expect(screen.getAllByText(/^# \d$/)).toHaveLength(5);
    expect(api.getBooksBySeries).toHaveBeenCalledWith(9);
  });

  it("should dispatch updateSeriesOrdersThunk with every volume when save is clicked", async () => {
    vi.mocked(api.getBooksBySeries).mockResolvedValue(volumes);
    const handleClose = vi.fn();
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={handleClose} />);

    await screen.findByText("Book 5");
    await user.click(screen.getByRole("button", { name: "OK" }));

    expect(seriesSlice.updateSeriesOrdersThunk).toHaveBeenCalledWith([1, 2, 3, 4, 5]);
    expect(handleClose).toHaveBeenCalled();
  });

  // A bookshelf refresh while the dialog is open must not throw away a drag in progress
  it("loads the series once per opening", async () => {
    const { store } = renderWithProviders(
      <EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />,
    );
    await screen.findByText("Book 1");

    vi.mocked(api.getAllBooksWithState).mockResolvedValue([volumes[0]]);
    await act(async () => {
      await store.dispatch(fetchBooksInSelectedCollection(null));
    });

    await waitFor(() => expect(screen.getByText("Book 3")).toBeInTheDocument());
    expect(api.getBooksBySeries).toHaveBeenCalledTimes(1);
  });

  // Saving after a failed read would renumber a series the dialog never saw
  it("says that the series could not be loaded and disables OK", async () => {
    vi.mocked(api.getBooksBySeries).mockRejectedValue(new Error("boom"));
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The books of this series could not be loaded. Close this dialog and open it again.",
    );
    expect(logError).toHaveBeenCalledWith(expect.stringContaining("Failed to fetch the books"));
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
  });

  it("loads the series again when reopened after a failure", async () => {
    vi.mocked(api.getBooksBySeries).mockRejectedValueOnce(new Error("boom"));
    renderWithProviders(<EditSeriesOrderHost />);
    await user.click(screen.getByRole("button", { name: "Open order" }));
    await screen.findByRole("alert");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Open order" }));

    expect(await screen.findByText("Book 1")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not show a late failure of another series", async () => {
    const slow = deferred<BookWithState[]>();
    vi.mocked(api.getBooksBySeries).mockReturnValueOnce(slow.promise);
    const { rerender } = renderWithProviders(
      <EditSeriesOrderDialog open={true} seriesId={8} onClose={vi.fn()} />,
    );

    rerender(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);
    await screen.findByText("Book 1");
    await act(async () => slow.reject(new Error("boom")));

    expect(logError).toHaveBeenCalledWith(expect.stringContaining("the books of series 8"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Book 1")).toBeInTheDocument();
  });

  // KeyboardSensor attaches its keydown listener in setTimeout(0): flush it after picking up.
  const flushSensor = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  it("cancels only the drag on Esc while a book is picked up, and closes on a second Esc", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);
    const onClose = vi.fn();
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={onClose} />);

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });
    act(() => {
      handle0.focus();
    });
    await user.keyboard(" ");
    await flushSensor();
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.picked-up", { name: books[0].displayName }),
      ),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.cancelled", { name: books[0].displayName }),
      ),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Esc when nothing is being dragged", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);
    const onClose = vi.fn();
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={onClose} />);

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });
    act(() => {
      handle0.focus();
    });
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("uses localized screen reader instructions", async () => {
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);
    await screen.findByText("Book 1");
    expect(
      screen.getByText(i18n.t("bookshelf.series.edit-order.instructions")),
    ).toBeInTheDocument();
  });

  it("reorders books from the keyboard, announces moves and drops, and saves the new order", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);
    const onClose = vi.fn();
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={onClose} />);

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });

    // Give the scrollable container and each list item vertical geometry so dnd-kit's
    // sortableKeyboardCoordinates and restrictToFirstScrollableAncestor resolve moves.
    const listContainer = screen.getByRole("list").parentElement;
    if (listContainer) {
      vi.spyOn(listContainer, "getBoundingClientRect").mockReturnValue({
        top: 0,
        bottom: 400,
        left: 0,
        right: 300,
        width: 300,
        height: 400,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    }
    const items = screen.getAllByRole("listitem");
    items.forEach((item, index) => {
      vi.spyOn(item, "getBoundingClientRect").mockReturnValue({
        top: index * 100,
        bottom: index * 100 + 80,
        left: 0,
        right: 300,
        width: 300,
        height: 80,
        x: 0,
        y: index * 100,
        toJSON: () => ({}),
      });
    });

    act(() => {
      handle0.focus();
    });
    await user.keyboard(" ");
    await flushSensor();
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.picked-up", { name: books[0].displayName }),
      ),
    ).toBeInTheDocument();

    // Move down to position 2 of 2
    await user.keyboard("{ArrowDown}");
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.moved", {
          name: books[0].displayName,
          position: 2,
          total: 2,
        }),
      ),
    ).toBeInTheDocument();

    // Move back up to position 1 of 2 (verifies return-to-origin announces after moving)
    await user.keyboard("{ArrowUp}");
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.moved", {
          name: books[0].displayName,
          position: 1,
          total: 2,
        }),
      ),
    ).toBeInTheDocument();

    // Move down again and drop at position 2 of 2
    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");
    expect(
      screen.getByText(
        i18n.t("bookshelf.series.edit-order.dropped", {
          name: books[0].displayName,
          position: 2,
          total: 2,
        }),
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(seriesSlice.updateSeriesOrdersThunk).toHaveBeenCalledWith([2, 1]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("detaches the keyboard drag sensor if the dialog closes mid-drag", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);
    const onClose = vi.fn();
    const { rerender } = renderWithProviders(
      <EditSeriesOrderDialog open={true} seriesId={9} onClose={onClose} />,
    );

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });
    act(() => {
      handle0.focus();
    });
    await user.keyboard(" ");
    await flushSensor();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<EditSeriesOrderDialog open={false} seriesId={9} onClose={onClose} />);

    // If KeyboardSensor stayed attached on document, Space would be intercepted and preventDefault() called.
    const probe = new KeyboardEvent("keydown", { key: " ", code: "Space", cancelable: true });
    act(() => {
      document.dispatchEvent(probe);
    });
    expect(probe.defaultPrevented).toBe(false);
  });

  it("restores focus to the opener when closed with Cancel during a keyboard drag", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);

    renderWithProviders(<EditSeriesOrderHost />);
    const opener = screen.getByRole("button", { name: "Open order" });
    await user.click(opener);

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });
    act(() => {
      handle0.focus();
    });
    await user.keyboard(" ");
    await flushSensor();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });

    expect(opener).toHaveFocus();
  });

  it("keeps keyboard-in-use false when closing mid-drag with the mouse", async () => {
    const books = volumes.slice(0, 2);
    vi.mocked(api.getBooksBySeries).mockResolvedValue(books);

    renderWithProviders(
      <BookshelfKeyboardProvider isActive>
        <KeyboardProbe />
        <EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />
      </BookshelfKeyboardProvider>,
    );

    const handle0 = await screen.findByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: books[0].displayName }),
    });
    act(() => {
      handle0.focus();
    });
    await user.keyboard(" ");
    await flushSensor();
    expect(screen.getByTestId("keyboard-in-use")).toHaveTextContent("true");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("keyboard-in-use")).toHaveTextContent("false");
  });

  it("renders the screen reader instructions and live region inside the dialog", async () => {
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);
    await screen.findByText("Book 1");
    const dialog = screen.getByRole("dialog");
    const instructions = screen.getByText(i18n.t("bookshelf.series.edit-order.instructions"));
    const liveRegion = screen.getByRole("status");
    expect(dialog.contains(instructions)).toBe(true);
    expect(dialog.contains(liveRegion)).toBe(true);
  });
});
