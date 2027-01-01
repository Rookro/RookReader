import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { createBasePreloadedState, type RootState, renderWithProviders } from "../../../test/utils";
import { loadBook, setImageIndex, setSpreadDisplayed } from "../slice";
import PageIndicator from "./PageIndicator";

const renderAt = (
  pageCount: number,
  index: number,
  isSpreadDisplayed = false,
  prepare: (state: RootState) => void = () => {},
) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.entries = Array.from({ length: pageCount }, (_, i) => `${i}.jpg`);
  preloadedState.reader.index = index;
  preloadedState.reader.isSpreadDisplayed = isSpreadDisplayed;
  preloadedState.settings.reader.comic.enableSpread = true;
  prepare(preloadedState);
  return renderWithProviders(<PageIndicator />, { preloadedState });
};

/** The text shown, without the zero-width space that MUI puts into a field's outline. */
const shown = () => screen.getByTestId("page-indicator").textContent.replace("\u200B", "");
/** The hidden text that takes the room. */
const reserved = () => screen.getByTestId("page-indicator").parentElement?.firstElementChild;

describe("PageIndicator", () => {
  it.each([
    ["one page", 10, 0, false, "1 / 10"],
    ["a spread", 10, 1, true, "2 - 3 / 10"],
    ["a last page that stands alone", 10, 9, true, "10 / 10"],
    ["no book", 0, 0, false, "0 / 0"],
  ])("tells %s", (_, count, index, isSpread, text) => {
    renderAt(count, index, isSpread);
    expect(shown()).toBe(text);
  });

  it.each([
    [0, "0 - 0 / 0"],
    [9, "0 - 0 / 9"],
    [10, "00 - 00 / 10"],
    [200, "000 - 000 / 200"],
  ])("keeps the room of the longest text a book of %i pages can have", (count, text) => {
    const { store } = renderAt(count, 0);
    expect(reserved()).toHaveTextContent(text);
    expect(reserved()).toHaveAttribute("aria-hidden", "true");
    expect(reserved()).not.toBeVisible();

    act(() => {
      store.dispatch(setImageIndex(1));
      store.dispatch(setSpreadDisplayed(true));
    });
    expect(reserved()).toHaveTextContent(text);
  });
});

describe("PageIndicator: typing a page number", () => {
  const field = () => screen.getByRole<HTMLInputElement>("textbox");
  const selected = () =>
    field().value.slice(field().selectionStart ?? 0, field().selectionEnd ?? 0);

  /** Page 16 of 188 in a view that is shown or not. */
  const renderInView = (isShown: boolean) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = Array.from({ length: 188 }, (_, i) => `${i}.jpg`);
    preloadedState.reader.index = 15;
    const ui = (shown: boolean) => (
      <ViewShownContext value={shown}>
        <PageIndicator />
      </ViewShownContext>
    );
    const { rerender } = renderWithProviders(ui(isShown), { preloadedState });
    return { rerender: (shown: boolean) => rerender(ui(shown)) };
  };

  it.each(["click", "Tab"])("is a field with the first number selected after %s", async (how) => {
    const user = userEvent.setup();
    renderAt(188, 15, true);
    expect(shown()).toBe("16 - 17 / 188");

    await (how === "click" ? user.click(field()) : user.tab());
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("16");
    expect(selected()).toBe("16");
    expect(shown()).toBe(" / 188");
  });

  it.each([
    ["128", 127],
    ["１２８", 127],
    ["0", 0],
    ["999", 187],
    ["abc", 15],
  ])("goes to %s with Enter, and gives the keys back", async (typed, index) => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15, true);
    await user.click(field());
    await user.keyboard(`${typed}{Enter}`);
    expect(store.getState().reader.index).toBe(index);
    expect(field()).not.toHaveFocus();
    expect(shown()).toMatch(new RegExp(`^${index + 1}\\b.* / 188$`));
  });

  it("leaves only the presses after the first one to the browser, which places the caret", () => {
    renderAt(188, 15);
    expect(fireEvent.mouseDown(field())).toBe(false);
    expect(field()).toHaveFocus();
    expect(fireEvent.mouseDown(field())).toBe(true);
  });

  it("stays with an empty field", async () => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15);
    await user.click(field());
    await user.keyboard("{Backspace}{Enter}");
    expect(store.getState().reader.index).toBe(15);
    expect(shown()).toBe("16 / 188");
  });

  it("cancels with Esc, which goes no further, and on leaving", async () => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15);
    await user.click(field());
    await user.keyboard("12");
    expect(fireEvent.keyDown(field(), { key: "Escape" })).toBe(false);
    expect(field()).not.toHaveFocus();
    expect(shown()).toBe("16 / 188");

    await user.click(field());
    expect(field()).toHaveValue("16");
    await user.keyboard("12");
    await user.click(document.body);
    expect(shown()).toBe("16 / 188");
    expect(store.getState().reader.index).toBe(15);
  });

  it.each([
    ["Enter of an input method", { key: "Enter", isComposing: true }],
    ["Esc of an input method", { key: "Escape", isComposing: true }],
    ["Ctrl+Enter", { key: "Enter", ctrlKey: true }],
  ])("leaves %s alone", async (_, init) => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15);
    await user.click(field());
    await user.keyboard("12");
    fireEvent.keyDown(field(), init);
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("12");
    expect(store.getState().reader.index).toBe(15);
  });

  it("keeps the number while another window has the focus", async () => {
    const user = userEvent.setup();
    renderAt(188, 15);
    await user.click(field());
    await user.keyboard("12");

    // The field stays the document's active element then.
    fireEvent.blur(field());
    expect(field()).toHaveValue("12");
    fireEvent.focus(field());
    expect(field()).toHaveValue("12");
    expect(selected()).toBe("");
  });

  it("is not disturbed by a page turned meanwhile", async () => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15);
    await user.click(field());
    await user.keyboard("12");
    act(() => {
      store.dispatch(setImageIndex(20));
    });
    expect(field()).toHaveValue("12");
    await user.keyboard("{Enter}");
    expect(store.getState().reader.index).toBe(11);
  });

  it("forgets the number with the book", async () => {
    const user = userEvent.setup();
    const { store } = renderAt(188, 15, false, (state) => {
      state.reader.history = ["/b.zip"];
      state.reader.historyIndex = 0;
    });
    await user.click(field());
    await user.keyboard("12");
    act(() => {
      store.dispatch(loadBook.pending("next", "/b.zip"));
    });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    act(() => {
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: ["1.jpg", "2.jpg", "3.jpg"],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book: null,
            readingDirection: "rtl",
          } as never,
          "next",
          "/b.zip",
        ),
      );
    });
    expect(field()).toHaveValue("1");
    expect(shown()).toBe("1 / 3");
  });

  it("forgets the number when the reader is hidden, which may send no blur", async () => {
    const user = userEvent.setup();
    const { rerender } = renderInView(true);
    await user.click(field());
    await user.keyboard("12");
    rerender(false);
    rerender(true);
    expect(field()).toHaveValue("16");
    expect(shown()).toBe("16 / 188");
  });

  it.each([0, 1])("is only a text with %i pages", (count) => {
    renderAt(count, 0);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("names pages, and in a novel sections", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const comic = renderAt(188, 15);
    expect(field()).toHaveAccessibleName("Page number (1 to 188)");
    await user.hover(field());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Type a page number to go to");
    // It would lie over the page while typing.
    await user.click(field());
    await vi.waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    comic.unmount();

    renderAt(12, 1, false, (state) => {
      state.reader.isNovel = true;
    });
    expect(field()).toHaveAccessibleName("Section number (1 to 12)");
    await user.hover(field());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Type a section number to go to");
    vi.useRealTimers();
  });

  it("is as wide as a spread where spreads can come, else as one number", () => {
    const grow = () => getComputedStyle(screen.getByTestId("page-number-box")).flexGrow;
    const spread = renderAt(188, 0);
    expect(grow()).toBe("1");
    spread.unmount();
    const single = renderAt(188, 0, false, (state) => {
      state.settings.reader.comic.enableSpread = false;
    });
    expect(grow()).toBe("0");
    expect(reserved()).toHaveTextContent("000 - 000 / 188");
    single.unmount();
    renderAt(12, 0, false, (state) => {
      state.reader.isNovel = true;
    });
    expect(grow()).toBe("0");
  });
});
