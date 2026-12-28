import { act, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setImageIndex, setSpreadDisplayed } from "../slice";
import PageIndicator from "./PageIndicator";

const renderAt = (pageCount: number, index: number, isSpreadDisplayed = false) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.entries = Array.from({ length: pageCount }, (_, i) => `${i}.jpg`);
  preloadedState.reader.index = index;
  preloadedState.reader.isSpreadDisplayed = isSpreadDisplayed;
  return renderWithProviders(<PageIndicator />, { preloadedState });
};

const shown = () => screen.getByTestId("page-indicator").textContent;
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
