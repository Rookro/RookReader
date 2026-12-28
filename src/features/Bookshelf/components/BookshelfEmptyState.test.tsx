import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RootState } from "../../../store/store";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import BookshelfEmptyState from "./BookshelfEmptyState";

const renderEmpty = (adjust: (state: RootState) => void = () => {}) => {
  const preloadedState = createBasePreloadedState();
  adjust(preloadedState);
  renderWithProviders(<BookshelfEmptyState onAddBooks={vi.fn()} onLeave={vi.fn()} />, {
    preloadedState,
  });
};

const ADD_HINT = "Drop files or folders here, or choose them with Add books.";

describe("BookshelfEmptyState", () => {
  it.each<[string, (state: RootState) => void, string, string | null, string]>([
    ["the bookshelf", () => {}, "There are no books on the bookshelf.", ADD_HINT, "Add books"],
    [
      "a collection",
      (state) => {
        state.collection.selectedId = 1;
      },
      "No books in this collection.",
      ADD_HINT,
      "Add books",
    ],
    [
      "a series, also in a collection",
      (state) => {
        state.collection.selectedId = 1;
        state.series.selectedId = 5;
      },
      "There are no books in this series.",
      ADD_HINT,
      "Add books",
    ],
    [
      "a tag, also in a series",
      (state) => {
        state.series.selectedId = 5;
        state.tag.selectedId = 2;
      },
      "There are no books with this tag here.",
      'Right-click a book and choose "Set tags" to give it a tag.',
      "Clear filter",
    ],
    [
      "a search, also with a tag",
      (state) => {
        state.collection.searchText = "abc";
        state.tag.selectedId = 2;
      },
      'No results for "abc".',
      null,
      "Clear search",
    ],
    [
      "a search box with spaces only",
      (state) => {
        state.collection.searchText = " \u3000";
      },
      "There are no books on the bookshelf.",
      ADD_HINT,
      "Add books",
    ],
  ])("tells about %s without books, and what to do", (_, adjust, sentence, hint, button) => {
    renderEmpty(adjust);

    expect(screen.getByText(sentence)).toBeInTheDocument();
    const texts = screen.getAllByText(/./, { selector: "p, h6" }).map((e) => e.textContent);
    expect(texts).toEqual(hint === null ? [sentence] : [sentence, hint]);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([button]);
  });
});
