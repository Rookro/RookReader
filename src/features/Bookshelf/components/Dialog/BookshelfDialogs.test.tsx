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
vi.mock("./EditSeriesOrderDialog", () => ({
  default: ({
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
        data-testid="edit-series-order"
        data-restore={String(!disableRestoreFocus)}
        onClick={onClose}
      >
        {String(seriesId)}
      </button>
    ) : null,
}));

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
    editSeriesOrderSeriesId: null,
    onBookDialogClose: vi.fn(),
    onEditSeriesOrderClose: vi.fn(),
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
  ] as const)("passes disableRestoreFocus to the %s dialog", (type) => {
    renderDialogs({
      dialogType: type,
      dialogBooks: [vol1],
      dialogBookIds: [1],
      editSeriesOrderSeriesId: 10,
      disableRestoreFocus: true,
    });
    expect(screen.getByTestId(type)).toHaveAttribute("data-restore", "false");
  });

  // The dialog loads the whole series itself; it only needs to know which one
  it("gives the edit-order dialog the series to edit", () => {
    const onEditSeriesOrderClose = vi.fn();
    renderDialogs({
      dialogType: "edit-series-order",
      editSeriesOrderSeriesId: 10,
      onEditSeriesOrderClose,
    });

    const dialog = screen.getByTestId("edit-series-order");
    expect(dialog.textContent).toBe("10");

    dialog.click();
    expect(onEditSeriesOrderClose).toHaveBeenCalled();
  });
});
