import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { useElementSize } from "../../../hooks/useElementSize";
import { createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { focusRingShadow } from "../../Bookshelf/components/focusRing";
import { setActiveView } from "../slice";
import MainContent from "./MainView";

// The reader is not under test, and it holds the window's drop listener while shown.
vi.mock("../../BookReader/components/BookReader", () => ({
  default: () => <div data-testid="book-reader" />,
}));
vi.mock("../../../hooks/useElementSize");

const books = [1, 2, 3].map((id) =>
  createMockBookWithState({ id, displayName: `Book ${id}`, filePath: `/b/${id}.zip` }),
);

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
// The reading card's ring: outside its reading ring, over its elevation.
const ring = focusRingShadow(
  testTheme,
  testTheme.palette.secondary.main,
  testTheme.shadows[8],
).replace(/,\s*/g, ",");

describe("switching to the bookshelf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAllBooksWithState).mockResolvedValue(books);
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  /** The reader shown with Book 2 open, settled after the start-up refetch. */
  const renderReading = async () => {
    const state = createBasePreloadedState();
    state.view.activeView = "reader";
    state.collection = { ...state.collection, books, status: "succeeded" };
    state.reader = { ...state.reader, book: books[1] };
    const result = renderWithProviders(<MainContent />, { preloadedState: state });
    await waitFor(() => expect(api.getAllBooksWithState).toHaveBeenCalled());
    await act(async () => {});
    return result;
  };

  const readingCard = () => screen.getByAltText("Book 2").closest(".MuiCard-root") as HTMLElement;

  it("entering by key shows the ring on the reading book", async () => {
    const { store } = await renderReading();
    act(() => {
      store.dispatch(setActiveView("bookshelf", true));
    });
    expect(shadowOf(readingCard())).toBe(ring);
  });

  it("entering by mouse shows no ring", async () => {
    const { store } = await renderReading();
    act(() => {
      store.dispatch(setActiveView("bookshelf", false));
    });
    expect(shadowOf(readingCard())).not.toBe(ring);
    expect(document.activeElement).toBe(screen.getByTestId("book-grid-container"));
  });
});
