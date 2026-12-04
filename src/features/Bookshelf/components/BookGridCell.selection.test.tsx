import { fireEvent, screen } from "@testing-library/react";
import { useCallback } from "react";
import { describe, expect, it, vi } from "vitest";
import type { BookWithState, Tag } from "../../../domain/entities";
import { createMockBookshelfActions, createMockBookWithState } from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import { useBookSelection } from "../hooks/useBookSelection";
import BookGridCell from "./BookGridCell";
import { BookSelectionProvider } from "./BookSelectionContext";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import { createGridFocusStore, GridFocusContext } from "./GridFocusContext";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => path }));
vi.mock("../../../components/ui/AutoScrollTypography/AutoScrollTypography", () => ({
  default: ({ text }: { text: string }) => <div>{text}</div>,
}));

const bookA = createMockBookWithState({ id: 1, displayName: "A" });
const bookB = createMockBookWithState({ id: 2, displayName: "B" });
const items = [
  { type: "book" as const, data: bookA },
  { type: "book" as const, data: bookB },
];
const TAGS: Tag[] = [];
const style = { top: 0, left: 0, width: 100, height: 100 };

/** Two real cells wired to the real selection, as BookGrid wires them. */
function TwoCells({ onBookSelect }: { onBookSelect: () => void }) {
  const { handleSelectionClick } = useBookSelection();
  const onBookClick = useCallback(
    (book: BookWithState, e: React.MouseEvent | React.KeyboardEvent) =>
      handleSelectionClick(book, e as React.MouseEvent, [bookA, bookB], onBookSelect),
    [handleSelectionClick, onBookSelect],
  );
  const common = {
    items,
    tags: TAGS,
    size: "medium" as const,
    columnCount: 2,
    enableAutoScroll: false,
    onBookClick,
    onSeriesClick: () => {},
    horizontalOffset: 0,
    focusedIndex: -1,
    style,
    rowIndex: 0,
    ariaAttributes: { "aria-colindex": 1, role: "gridcell" as const },
  };
  return (
    <>
      <BookGridCell {...common} columnIndex={0} />
      <BookGridCell {...common} columnIndex={1} />
    </>
  );
}

describe("BookGridCell selection", () => {
  // A cell memoised on a stale handler would see no selection and open the book
  it("plain click with an active selection selects instead of opening", () => {
    const onBookSelect = vi.fn();
    renderWithProviders(
      <BookshelfActionsContext.Provider value={createMockBookshelfActions()}>
        <GridFocusContext.Provider value={createGridFocusStore()}>
          <BookSelectionProvider>
            <TwoCells onBookSelect={onBookSelect} />
          </BookSelectionProvider>
        </GridFocusContext.Provider>
      </BookshelfActionsContext.Provider>,
    );
    const cards = screen.getAllByRole("button");

    fireEvent.click(cards[0], { ctrlKey: true });
    fireEvent.click(cards[1]);

    expect(onBookSelect).not.toHaveBeenCalled();
  });
});
