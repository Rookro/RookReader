import { error as logError } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import i18n from "../../../../i18n/config";
import { createMockBookWithState } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import * as seriesSlice from "../../seriesSlice";
import { fetchBooksInSelectedCollection } from "../../slice";
import EditSeriesOrderDialog from "./EditSeriesOrderDialog";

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
  it("disables OK when the series could not be loaded", async () => {
    vi.mocked(api.getBooksBySeries).mockRejectedValue(new Error("boom"));
    renderWithProviders(<EditSeriesOrderDialog open={true} seriesId={9} onClose={vi.fn()} />);

    // Disabled while loading too, so check it once the failure has been handled.
    await waitFor(() =>
      expect(logError).toHaveBeenCalledWith(expect.stringContaining("Failed to fetch the books")),
    );
    expect(screen.getByRole("button", { name: "OK" })).toBeDisabled();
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
});
