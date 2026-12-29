import type { SxProps, Theme } from "@mui/material";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setActiveView } from "../slice";
import MainContent from "./MainView";

const broken = vi.hoisted(() => ({ reader: false, bookshelf: false }));

vi.mock("../../BookReader/components/BookReader", () => ({
  default: ({ sx }: { sx: SxProps<Theme> }) => {
    if (broken.reader) {
      throw new Error("boom");
    }
    return <div data-testid="book-reader" style={sx as React.CSSProperties} />;
  },
}));
vi.mock("../../Bookshelf/components/Bookshelf", () => ({
  default: ({ sx }: { sx: SxProps<Theme> }) => {
    if (broken.bookshelf) {
      throw new Error("boom");
    }
    return <div data-testid="bookshelf" style={sx as React.CSSProperties} />;
  },
}));

const READER_MESSAGE = "The reader could not be shown.";

const renderView = (activeView: "reader" | "bookshelf") => {
  const preloadedState = createBasePreloadedState();
  preloadedState.view.activeView = activeView;
  return renderWithProviders(<MainContent />, { preloadedState });
};

describe("MainContent when a view cannot be rendered", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    broken.reader = false;
    broken.bookshelf = false;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => consoleError.mockRestore();
  });

  it.each([
    ["reader", READER_MESSAGE, "Show bookshelf", "bookshelf"],
    ["bookshelf", "The bookshelf could not be shown.", "Show reader", "book-reader"],
  ] as const)("leads from a broken %s to the other view", async (view, message, button, other) => {
    broken[view] = true;
    renderView(view);
    expect(screen.getByText(message)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: button }));

    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(screen.getByTestId(other)).not.toHaveStyle("display: none");
  });

  it("tells whether a key pressed the button", async () => {
    broken.reader = true;
    const { store } = renderView("reader");

    screen.getByRole("button", { name: "Show bookshelf" }).focus();
    await user.keyboard("{Enter}");

    expect(store.getState().view).toMatchObject({
      activeView: "bookshelf",
      enteredByKeyboard: true,
    });
  });

  it("does not show the error of the hidden view", () => {
    broken.reader = true;
    renderView("bookshelf");

    expect(screen.getByTestId("bookshelf")).toBeInTheDocument();
    expect(screen.queryByText(READER_MESSAGE)).not.toBeInTheDocument();
  });

  it("tries a view again when it is shown again", async () => {
    broken.reader = true;
    const { store } = renderView("reader");
    await user.click(screen.getByRole("button", { name: "Show bookshelf" }));
    broken.reader = false;

    act(() => {
      store.dispatch(setActiveView("reader"));
    });

    expect(screen.getByTestId("book-reader")).not.toHaveStyle("display: none");
  });
});
