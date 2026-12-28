import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { bookPathOpened } from "../slice";
import BookTitleBox from "./BookTitleBox";

const PATH = "/books/Vol 1.zip";

const renderAt = (path: string | null, loadFailed = false) => {
  const preloadedState = createBasePreloadedState();
  if (path !== null) {
    preloadedState.reader.history = [path];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.book = loadFailed ? null : createMockBookWithState({ id: 1 });
    preloadedState.reader.loadFailed = loadFailed;
  }
  const { store } = renderWithProviders(<BookTitleBox />, { preloadedState });
  return { store, input: screen.getByRole<HTMLInputElement>("textbox", { name: /Path of/ }) };
};

const title = () => screen.queryByTestId("reader-title");
const selected = (input: HTMLInputElement) =>
  input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);

describe("BookTitleBox", () => {
  const user = userEvent.setup();
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    [PATH, "Vol 1.zip"],
    ["C:\\books\\comic.zip\\Vol.1", "comic.zip/Vol.1"],
  ])("shows the title of %s over its path", (path, name) => {
    const { input } = renderAt(path);

    expect(title()).toHaveTextContent(name);
    // Screen readers get the path of the box itself.
    expect(title()?.closest("[aria-hidden=true]")).not.toBeNull();
    expect(input).toHaveValue(path);
    expect(input).toHaveStyle({ color: "rgba(0, 0, 0, 0)" });
  });

  it.each([
    ["a click", (input: HTMLElement) => user.click(input)],
    ["Tab", () => user.tab()],
  ])("shows the whole path, selected, after %s", async (_, enter) => {
    const { input } = renderAt(PATH);

    await enter(input);

    expect(input).toHaveFocus();
    expect(title()).not.toBeInTheDocument();
    expect(input).not.toHaveStyle({ color: "rgba(0, 0, 0, 0)" });
    expect(selected(input)).toBe(PATH);

    await user.keyboard("/other");
    expect(input).toHaveValue("/other");
  });

  it("looks like a title until it is edited, then like the other path box", async () => {
    const { input } = renderAt(PATH);
    const outline = () => input.parentElement?.querySelector("fieldset") as HTMLElement;
    expect(screen.getByTestId("MenuBookOutlinedIcon")).toBeInTheDocument();
    expect(outline()).toHaveStyle({ borderColor: "rgba(0, 0, 0, 0)" });

    await user.click(input);

    expect(screen.queryByTestId("MenuBookOutlinedIcon")).not.toBeInTheDocument();
    expect(outline()).not.toHaveStyle({ borderColor: "rgba(0, 0, 0, 0)" });
  });

  it("leaves a click in the box being edited to the browser", async () => {
    const { input } = renderAt(PATH);

    // fireEvent answers false for a prevented event.
    expect(fireEvent.mouseDown(input)).toBe(false);
    expect(fireEvent.mouseDown(input)).toBe(true);
  });

  it("leaves a click after Tab to the browser", async () => {
    const { input } = renderAt(PATH);
    await user.tab();
    expect(fireEvent.mouseDown(input)).toBe(true);
  });

  it("leaves a click to the browser once something was typed in the window that is back", async () => {
    const { input } = renderAt(PATH);
    await user.click(input);
    fireEvent.blur(input);
    fireEvent.focus(input);
    await user.keyboard("/other");
    expect(fireEvent.mouseDown(input)).toBe(true);
  });

  it("leaves the right button to the context menu", () => {
    const { input } = renderAt(PATH);
    expect(fireEvent.mouseDown(input, { button: 2 })).toBe(true);
  });

  // The window's own blur and focus: the box stays the document's active element. The click that
  // brings the window back may come after its focus event or without one.
  it.each([
    ["before the focus event", false],
    ["after the focus event", true],
  ])("is selected again by the click that brings the window back, %s", async (_, isFocusSent) => {
    const { input } = renderAt(PATH);
    await user.click(input);
    fireEvent.blur(input);
    expect(title()).toBeInTheDocument();
    if (isFocusSent) {
      fireEvent.focus(input);
    }

    // fireEvent answers false for a prevented event.
    expect(fireEvent.mouseDown(input)).toBe(false);

    expect(title()).not.toBeInTheDocument();
    expect(selected(input)).toBe(PATH);
    expect(fireEvent.mouseDown(input)).toBe(true);
  });

  it("shows the title again after Esc", async () => {
    const { input } = renderAt(PATH);
    await user.click(input);

    await user.keyboard("{Escape}");

    expect(title()).toHaveTextContent("Vol 1.zip");
    expect(input).not.toHaveFocus();
  });

  it("is left with Enter on the open book, which is not opened again", async () => {
    const { input } = renderAt(PATH);
    await user.click(input);

    await user.keyboard("{Enter}");

    await waitFor(() => expect(input).not.toHaveFocus());
    expect(title()).toBeInTheDocument();
    expect(api.openBook).not.toHaveBeenCalled();
  });

  it("keeps a refused path to be corrected", async () => {
    const { input } = renderAt(PATH);
    await user.click(input);

    await user.keyboard("books{Enter}");

    await act(async () => {});
    expect(input).toHaveValue("books");
    expect(input).toHaveFocus();
    expect(title()).not.toBeInTheDocument();
  });

  it("shows the title of a book opened while the box is edited", async () => {
    const { store, input } = renderAt(PATH);
    await user.click(input);

    act(() => {
      store.dispatch(bookPathOpened({ path: "/books/Vol 2.zip", origin: null }));
    });

    expect(title()).toHaveTextContent("Vol 2.zip");
  });

  it("asks for a path without a book", async () => {
    const { input } = renderAt(null);

    expect(title()).not.toBeInTheDocument();
    expect(input).toHaveAttribute("placeholder", "Enter a path to open a book");
    await user.hover(input);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("tells the path and that it can be edited, until it is", async () => {
    const { input } = renderAt(PATH);

    await user.hover(input);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent(PATH);
    expect(tooltip).toHaveTextContent("Click to edit the path");

    await user.click(input);
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  });
});
