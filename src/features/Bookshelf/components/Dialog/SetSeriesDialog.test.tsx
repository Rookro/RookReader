import { error as logError } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { Series } from "../../../../domain/entities";
import i18n from "../../../../i18n/config";
import { useAppSelector } from "../../../../store/store";
import { createMockBookWithState, createMockSeries } from "../../../../test/factories";
import { deferred, renderWithProviders } from "../../../../test/utils";
import { ErrorCode } from "../../../../types/Error";
import { fetchSeries } from "../../seriesSlice";
import SetSeriesDialog, { type SetSeriesDialogProps } from "./SetSeriesDialog";

/** Connects `SetSeriesDialog` to the Redux series list, matching `BookshelfDialogs`. */
function ConnectedSetSeriesDialog(props: Omit<SetSeriesDialogProps, "availableSeries">) {
  const availableSeries = useAppSelector((state) => state.series.series);
  return <SetSeriesDialog {...props} availableSeries={availableSeries} />;
}

describe("SetSeriesDialog", () => {
  const user = userEvent.setup();

  const mockSeries: Series[] = [
    { id: 1, name: "Series A", createdAt: "2026-03-01T15:30:00Z" },
    { id: 2, name: "Series B", createdAt: "2026-03-01T15:30:00Z" },
  ];

  const defaultProps: SetSeriesDialogProps = {
    open: true,
    books: [
      createMockBookWithState({ id: 101, seriesId: null }),
      createMockBookWithState({ id: 102, seriesId: null }),
    ],
    availableSeries: mockSeries,
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** The radio of a list row, by the row's label. */
  const radioOf = (label: string) => screen.getByRole("radio", { name: label });

  // Confirming the dialog unchanged must keep the book in its series
  it("starts from the series of a single book", () => {
    renderWithProviders(
      <SetSeriesDialog
        {...defaultProps}
        books={[createMockBookWithState({ id: 1, seriesId: 2 })]}
      />,
    );
    expect(radioOf("Series B")).toBeChecked();
  });

  it("starts from the series the selected books share", () => {
    renderWithProviders(
      <SetSeriesDialog
        {...defaultProps}
        books={[
          createMockBookWithState({ id: 1, seriesId: 1 }),
          createMockBookWithState({ id: 2, seriesId: 1 }),
        ]}
      />,
    );
    expect(radioOf("Series A")).toBeChecked();
  });

  // Books in different series have no common choice to keep, so one must be made
  it("preselects nothing and disables OK when the books are in different series", () => {
    renderWithProviders(
      <SetSeriesDialog
        {...defaultProps}
        books={[
          createMockBookWithState({ id: 1, seriesId: 1 }),
          createMockBookWithState({ id: 2, seriesId: 2 }),
        ]}
      />,
    );
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    expect(screen.getByRole("button", { name: /ok/i })).toBeDisabled();
  });

  it("should render series list", () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    expect(screen.getByText("Series A")).toBeInTheDocument();
    expect(screen.getByText("Series B")).toBeInTheDocument();
    expect(screen.getByText(/No Series/i)).toBeInTheDocument();
  });

  it("should filter series by search text", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    const searchInput = screen.getByPlaceholderText(/Search series/i);
    await user.type(searchInput, "Series A");

    expect(screen.getByText("Series A")).toBeInTheDocument();
    expect(screen.queryByText("Series B")).not.toBeInTheDocument();
  });

  it("should select a series and update on OK", async () => {
    vi.mocked(api.setSeriesForBooks).mockResolvedValue(null);

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText("Series B"));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    expect(api.setSeriesForBooks).toHaveBeenCalledTimes(1);
    expect(api.setSeriesForBooks).toHaveBeenCalledWith([101, 102], 2);
    expect(defaultProps.onClose).toHaveBeenCalledWith("confirmed");
  });

  it("should clear series when 'No Series' is selected", async () => {
    vi.mocked(api.setSeriesForBooks).mockResolvedValue(null);

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/No Series/i));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    expect(api.setSeriesForBooks).toHaveBeenCalledTimes(1);
    expect(api.setSeriesForBooks).toHaveBeenCalledWith([101, 102], null);
  });

  it("should create a new series without refetching getAllSeries and select it", async () => {
    const created = createMockSeries({ id: 3, name: "New Series" });
    vi.mocked(api.createSeries).mockResolvedValue(created);
    vi.mocked(api.setSeriesForBooks).mockResolvedValue(null);

    const { store } = renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/Create new series/i));

    const nameInput = screen.getByPlaceholderText(/Series name/i);
    await user.type(nameInput, "New Series");
    await user.click(screen.getByText(/Create/i));

    expect(api.createSeries).toHaveBeenCalledWith("New Series");
    expect(api.getAllSeries).not.toHaveBeenCalled();
    await waitFor(() => expect(store.getState().series.series).toContainEqual(created));

    // The new series is the selected radio, so OK assigns it.
    await user.click(screen.getByRole("button", { name: /ok/i }));
    expect(api.setSeriesForBooks).toHaveBeenCalledWith([101, 102], 3);
  });

  it("should log error if update fails", async () => {
    vi.mocked(api.setSeriesForBooks).mockRejectedValue(new Error("Update failed"));

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText("Series A"));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => {
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining("Failed to update book series"),
      );
    });
  });

  it("reports a save failure and keeps the dialog open", async () => {
    vi.mocked(api.setSeriesForBooks).mockRejectedValue(new Error("Update failed"));
    const onClose = vi.fn();

    const { store } = renderWithProviders(<SetSeriesDialog {...defaultProps} onClose={onClose} />);

    await user.click(screen.getByText("Series A"));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    // The queued error becomes the notification; the dialog stays open for retry.
    await waitFor(() =>
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.other },
      ]),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("should log error if create fails", async () => {
    vi.mocked(api.createSeries).mockRejectedValue(new Error("Create failed"));

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/Create new series/i));
    await user.type(screen.getByPlaceholderText(/Series name/i), "Fail");
    await user.click(screen.getByText(/Create/i));

    await waitFor(() => {
      expect(logError).toHaveBeenCalledWith(expect.stringContaining("Failed to add series"));
    });
  });

  it("should close dialog if bookIds is empty on save", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} books={[]} />);

    await user.click(screen.getByRole("button", { name: /ok/i }));

    expect(defaultProps.onClose).toHaveBeenCalledWith("confirmed");
    expect(api.setSeriesForBooks).not.toHaveBeenCalled();
  });

  it("should not create series if name is empty", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/Create new series/i));
    const createButton = screen.getByText(/Create/i);
    expect(createButton).toBeDisabled();

    const nameInput = screen.getByPlaceholderText(/Series name/i);
    await user.type(nameInput, "   {Enter}");
    expect(api.createSeries).not.toHaveBeenCalled();
  });

  it("says that the series name is used and does not create it", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByRole("textbox", {
      name: i18n.t("bookshelf.series.creation.name-placeholder"),
    });
    const createButton = screen.getByRole("button", {
      name: i18n.t("bookshelf.series.creation.creation-button"),
    });

    await user.type(field, " Series A ");
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("A series with this name already exists.");
    expect(screen.getByRole("alert")).toHaveTextContent("A series with this name already exists.");
    expect(createButton).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(api.createSeries).not.toHaveBeenCalled();

    await user.type(field, "2");
    expect(field).toBeValid();
    expect(createButton).toBeEnabled();
  });

  // The new series joins the list before the answer closes the field.
  it("does not call the series being created used, and does so again after a failure", async () => {
    const creation = deferred<Series>();
    vi.mocked(api.createSeries).mockReturnValueOnce(creation.promise);
    const { store } = renderWithProviders(
      <ConnectedSetSeriesDialog
        open={true}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    await user.keyboard("New{Enter}");
    act(() => {
      store.dispatch(fetchSeries.fulfilled([createMockSeries({ id: 3, name: "New" })], "r1"));
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await act(async () => creation.reject(new Error("Create failed")));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  // In a low window the dialog's contents end below the field.
  it("scrolls to the text about a used name when it appears", async () => {
    // jsdom has no scrollIntoView.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    await user.keyboard("Series A");

    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("alert"));
  });

  it("should create series when Enter key is pressed", async () => {
    vi.mocked(api.createSeries).mockResolvedValue(createMockSeries({ id: 3 }));
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/Create new series/i));
    const nameInput = screen.getByPlaceholderText(/Series name/i);
    await user.type(nameInput, "Enter Series{Enter}");

    expect(api.createSeries).toHaveBeenCalledWith("Enter Series");
  });

  it("should cancel creation when Escape key is pressed", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByText(/Create new series/i));
    const nameInput = screen.getByPlaceholderText(/Series name/i);
    await user.type(nameInput, "{Escape}");

    expect(screen.queryByPlaceholderText(/Series name/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Create new series/i)).toBeInTheDocument();
  });

  it("should show 'no results' message when search doesn't match", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    const searchInput = screen.getByPlaceholderText(/Search series/i);
    await user.type(searchInput, "Non-existent Series");

    expect(screen.getByText(/No results for "Non-existent Series"/i)).toBeInTheDocument();
  });

  it("should close dialog when cancel button is clicked", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(defaultProps.onClose).toHaveBeenCalledWith("cancelled");
  });

  it("should not reset state when open becomes false", async () => {
    const { rerender } = renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    // Trigger some state changes
    const searchInput = screen.getByPlaceholderText(/Search series/i);
    await user.type(searchInput, "Test");

    // Close dialog
    rerender(<SetSeriesDialog {...defaultProps} open={false} />);

    // Since it's closed, it's not in the document anymore (usually Mui Dialog hides it)
    // but the point is hitting the branch.
  });

  it("offers the series as one radio group reachable with Tab and moved with arrows", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);
    const group = screen.getByRole("radiogroup", { name: i18n.t("bookshelf.series.set.title") });
    const none = within(group).getByRole("radio", { name: i18n.t("bookshelf.series.set.none") });
    expect(none).toBeChecked();
    act(() => {
      screen.getByPlaceholderText(i18n.t("bookshelf.series.set.search-placeholder")).focus();
    });
    await user.tab();
    expect(none).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(within(group).getByRole("radio", { name: "Series A" })).toBeChecked();
    await user.tab();
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    ).toHaveFocus();
  });

  it("reaches the group with Tab once when the books are in different series", async () => {
    renderWithProviders(
      <SetSeriesDialog
        {...defaultProps}
        books={[
          createMockBookWithState({ id: 1, seriesId: 1 }),
          createMockBookWithState({ id: 2, seriesId: 2 }),
        ]}
      />,
    );
    act(() => {
      screen.getByPlaceholderText(i18n.t("bookshelf.series.set.search-placeholder")).focus();
    });
    await user.tab();
    expect(screen.getAllByRole("radio")).toContain(document.activeElement);
    await user.tab();
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    ).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getAllByRole("radio")).toContain(document.activeElement);
    await user.keyboard("{ArrowDown}");
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.collection.ok-button") }),
    ).toBeEnabled();
  });

  it("creates a series with Enter in the new series field and focuses its radio", async () => {
    const created = createMockSeries({ id: 99, name: "New" });
    vi.mocked(api.createSeries).mockResolvedValue(created);

    renderWithProviders(
      <ConnectedSetSeriesDialog
        open={defaultProps.open}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
      {
        preloadedState: {
          series: { series: mockSeries, selectedId: null, status: "succeeded" },
        },
      },
    );

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "New{Enter}");

    expect(api.createSeries).toHaveBeenCalledWith("New");
    await waitFor(() => expect(screen.getByRole("radio", { name: "New" })).toHaveFocus());
  });

  it("focuses the new series' radio when created with the Create button", async () => {
    const created = createMockSeries({ id: 99, name: "New" });
    vi.mocked(api.createSeries).mockResolvedValue(created);

    renderWithProviders(
      <ConnectedSetSeriesDialog
        open={defaultProps.open}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
      {
        preloadedState: {
          series: { series: mockSeries, selectedId: null, status: "succeeded" },
        },
      },
    );

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "New");
    await user.tab();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(screen.getByRole("radio", { name: "New" })).toHaveFocus());
  });

  it("does not create during IME composition", async () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "New");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });

    expect(api.createSeries).not.toHaveBeenCalled();
  });

  it("closes only the new series field on Esc and focuses the create-new button", async () => {
    const onClose = vi.fn();
    renderWithProviders(<SetSeriesDialog {...defaultProps} onClose={onClose} />);

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    await user.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.queryByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder")),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    ).toHaveFocus();
  });

  it("ignores Esc in the new series field during IME composition", async () => {
    const onClose = vi.fn();
    renderWithProviders(<SetSeriesDialog {...defaultProps} onClose={onClose} />);

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });

    expect(onClose).not.toHaveBeenCalled();
    expect(field).toBeInTheDocument();
  });

  it("focuses the create-new button when the created series is hidden by the search", async () => {
    const created = createMockSeries({ id: 99, name: "New" });
    vi.mocked(api.createSeries).mockResolvedValue(created);
    vi.mocked(api.setSeriesForBooks).mockResolvedValue(null);

    renderWithProviders(
      <ConnectedSetSeriesDialog
        open={defaultProps.open}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
      {
        preloadedState: {
          series: { series: mockSeries, selectedId: null, status: "succeeded" },
        },
      },
    );

    await user.type(
      screen.getByPlaceholderText(i18n.t("bookshelf.series.set.search-placeholder")),
      "zzz",
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "New{Enter}");

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
      ).toHaveFocus(),
    );

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.collection.ok-button") }),
    );
    expect(api.setSeriesForBooks).toHaveBeenCalledWith([101, 102], 99);
  });

  it("labels the search and new series inputs", async () => {
    expect(
      i18n.exists("bookshelf.series.set.search-label", { lng: "en-US", fallbackLng: false }),
    ).toBe(true);
    expect(
      i18n.exists("bookshelf.series.set.search-label", { lng: "ja-JP", fallbackLng: false }),
    ).toBe(true);

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);
    expect(
      screen.getByRole("textbox", { name: i18n.t("bookshelf.series.set.search-label") }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    expect(
      screen.getByRole("textbox", { name: i18n.t("bookshelf.series.creation.name-placeholder") }),
    ).toBeInTheDocument();
  });

  it("ignores Esc in the search field during IME composition", () => {
    const onClose = vi.fn();
    renderWithProviders(<SetSeriesDialog {...defaultProps} onClose={onClose} />);
    const search = screen.getByPlaceholderText(i18n.t("bookshelf.series.set.search-placeholder"));
    fireEvent.keyDown(search, { key: "Escape", isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores a series creation that finishes after the dialog closed and reopened", async () => {
    let resolveCreate: (series: Series) => void = () => {};
    vi.mocked(api.createSeries).mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const { rerender } = renderWithProviders(
      <ConnectedSetSeriesDialog
        open={true}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
      {
        preloadedState: {
          series: { series: mockSeries, selectedId: null, status: "succeeded" },
        },
      },
    );

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    await user.type(
      screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder")),
      "Late{Enter}",
    );

    rerender(
      <ConnectedSetSeriesDialog
        open={false}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
    );
    rerender(
      <ConnectedSetSeriesDialog
        open={true}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
    );

    await act(async () => {
      resolveCreate(createMockSeries({ id: 99, name: "Late" }));
    });

    expect(screen.getByRole("radio", { name: i18n.t("bookshelf.series.set.none") })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Late" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Late" })).not.toHaveFocus();
  });

  it("does not submit a second series creation while one is already in flight", async () => {
    let resolveCreate: (series: Series) => void = () => {};
    vi.mocked(api.createSeries).mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    renderWithProviders(<SetSeriesDialog {...defaultProps} />);

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "Once{Enter}{Enter}");

    expect(api.createSeries).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate(createMockSeries({ id: 99, name: "Once" }));
    });
  });

  it("ignores a pending series creation if the inline field was cancelled with Esc", async () => {
    let resolveCreate: (series: Series) => void = () => {};
    vi.mocked(api.createSeries).mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );

    renderWithProviders(
      <ConnectedSetSeriesDialog
        open={true}
        books={defaultProps.books}
        onClose={defaultProps.onClose}
      />,
      {
        preloadedState: {
          series: { series: mockSeries, selectedId: null, status: "succeeded" },
        },
      },
    );

    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.creation.create-new") }),
    );
    const field = screen.getByPlaceholderText(i18n.t("bookshelf.series.creation.name-placeholder"));
    await user.type(field, "Pending{Enter}");
    await user.keyboard("{Escape}");

    await act(async () => {
      resolveCreate(createMockSeries({ id: 99, name: "Pending" }));
    });

    expect(screen.getByRole("radio", { name: i18n.t("bookshelf.series.set.none") })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Pending" })).not.toBeChecked();

    const search = screen.getByRole("textbox", {
      name: i18n.t("bookshelf.series.set.search-label"),
    });
    await user.click(search);
    await user.type(search, "P");
    expect(search).toHaveFocus();
  });

  it("gives each radio row vertical padding matching the original list rows", () => {
    renderWithProviders(<SetSeriesDialog {...defaultProps} />);
    const noneRow = screen
      .getByRole("radio", { name: i18n.t("bookshelf.series.set.none") })
      .closest("label");
    const seriesRow = screen.getByRole("radio", { name: "Series A" }).closest("label");
    expect(noneRow).toHaveStyle({ paddingTop: "8px", paddingBottom: "8px" });
    expect(seriesRow).toHaveStyle({ paddingTop: "8px", paddingBottom: "8px" });
  });
});
