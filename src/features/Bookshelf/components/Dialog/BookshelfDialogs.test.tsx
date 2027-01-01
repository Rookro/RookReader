import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createMockBookWithState, createMockSeries } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import BookshelfDialogs, { type BookshelfDialogsProps } from "./BookshelfDialogs";

/** A stub dialog that shows whether it restores the focus. */
const { stub } = vi.hoisted(() => ({
  stub:
    (testId: string) =>
    ({ open, disableRestoreFocus }: { open: boolean; disableRestoreFocus?: boolean }) =>
      open ? <div data-testid={testId} data-restore={String(!disableRestoreFocus)} /> : null,
}));

vi.mock("./SetCollectionsDialog", () => ({ default: stub("set-collections") }));
vi.mock("./SetBookTagsDialog", () => ({ default: stub("set-tags") }));
vi.mock("./SetSeriesDialog", () => ({ default: stub("set-series") }));
vi.mock("./BookDeleteDialog", () => ({
  default: ({
    open,
    onClose,
    disableRestoreFocus,
  }: {
    open: boolean;
    onClose: (outcome: string) => void;
    disableRestoreFocus?: boolean;
  }) =>
    open ? (
      <button
        type="button"
        data-testid="delete-books"
        data-restore={String(!disableRestoreFocus)}
        onClick={() => onClose("confirmed")}
      >
        close
      </button>
    ) : null,
}));
/** A stub of a dialog that acts on one series. */
const { seriesStub } = vi.hoisted(() => ({
  seriesStub:
    (testId: string) =>
    ({
      open,
      seriesId,
      onClose,
      disableRestoreFocus,
    }: {
      open: boolean;
      seriesId: number | null;
      onClose: () => void;
      disableRestoreFocus?: boolean;
    }) =>
      open ? (
        <button
          type="button"
          data-testid={testId}
          data-restore={String(!disableRestoreFocus)}
          onClick={onClose}
        >
          {String(seriesId)}
        </button>
      ) : null,
}));
vi.mock("./EditSeriesOrderDialog", () => ({ default: seriesStub("edit-series-order") }));
vi.mock("./RenameSeriesDialog", () => ({ default: seriesStub("rename-series") }));

describe("BookshelfDialogs", () => {
  const vol1 = createMockBookWithState({
    id: 1,
    displayName: "Vol 1",
    seriesId: 10,
    seriesOrder: 1,
  });
  const vol2 = createMockBookWithState({
    id: 2,
    displayName: "Vol 2",
    seriesId: 10,
    seriesOrder: 2,
  });
  const other = createMockBookWithState({ id: 3, displayName: "Other", seriesId: 11 });

  const defaultProps: BookshelfDialogsProps = {
    dialogType: null,
    dialogBooks: [],
    dialogBookIds: [],
    dialogSeriesId: null,
    onBookDialogClose: vi.fn(),
    onSeriesDialogClose: vi.fn(),
    disableRestoreFocus: false,
  };

  const renderDialogs = (props: Partial<BookshelfDialogsProps>) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.books = [vol2, other, vol1];
    preloadedState.series.series = [createMockSeries({ id: 10 }), createMockSeries({ id: 11 })];
    return renderWithProviders(<BookshelfDialogs {...defaultProps} {...props} />, {
      preloadedState,
    });
  };

  it("renders no dialog when none is open", () => {
    renderDialogs({});
    for (const id of [
      "set-collections",
      "set-tags",
      "set-series",
      "delete-books",
      "edit-series-order",
      "rename-series",
    ]) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
  });

  it.each(["set-collections", "set-tags", "set-series", "delete-books"] as const)(
    "opens only the %s dialog",
    (type) => {
      renderDialogs({ dialogType: type, dialogBooks: [vol1], dialogBookIds: [1] });
      expect(screen.getByTestId(type)).toBeInTheDocument();
      expect(screen.queryByTestId("edit-series-order")).not.toBeInTheDocument();
    },
  );

  it("closes a book dialog through onBookDialogClose", () => {
    const onBookDialogClose = vi.fn();
    renderDialogs({ dialogType: "delete-books", dialogBooks: [vol1], onBookDialogClose });

    screen.getByTestId("delete-books").click();
    expect(onBookDialogClose).toHaveBeenCalledWith("confirmed");
  });

  it.each([
    "set-collections",
    "set-tags",
    "set-series",
    "delete-books",
    "edit-series-order",
    "rename-series",
  ] as const)("passes disableRestoreFocus to the %s dialog", (type) => {
    renderDialogs({
      dialogType: type,
      dialogBooks: [vol1],
      dialogBookIds: [1],
      dialogSeriesId: 10,
      disableRestoreFocus: true,
    });
    expect(screen.getByTestId(type)).toHaveAttribute("data-restore", "false");
  });

  // The dialogs look the series up themselves; they only need to know which one.
  it.each(["edit-series-order", "rename-series"] as const)(
    "opens only the %s dialog, for its series",
    (type) => {
      const onSeriesDialogClose = vi.fn();
      renderDialogs({ dialogType: type, dialogSeriesId: 10, onSeriesDialogClose });

      const dialog = screen.getByRole("button");
      expect(dialog).toHaveAttribute("data-testid", type);
      expect(dialog.textContent).toBe("10");

      dialog.click();
      expect(onSeriesDialogClose).toHaveBeenCalled();
    },
  );
});
