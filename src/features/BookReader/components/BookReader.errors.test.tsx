import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../test/utils";
import { openBook } from "../slice";
import BookReader from "./BookReader";

const comic = vi.hoisted(() => ({ isBroken: true }));

vi.mock("../../SidePane/components/SideTabs", () => ({ default: () => <div /> }));
vi.mock("../../SidePane/components/SidePanels", () => ({
  default: () => <div data-testid="side-panels" />,
}));
vi.mock("./ControlSlider", () => ({ default: () => <div data-testid="control-slider" /> }));
vi.mock("./ReaderToolbar", () => ({ default: () => <div data-testid="reader-toolbar" /> }));
vi.mock("./ComicReader", () => ({
  default: () => {
    if (comic.isBroken) {
      throw new Error("boom");
    }
    return <div data-testid="comic-reader" />;
  },
}));
vi.mock("./NovelReader", () => ({ default: () => <div data-testid="novel-reader" /> }));

const MESSAGE = "The pages could not be shown.";

describe("BookReader when its pages cannot be rendered", () => {
  beforeEach(() => {
    comic.isBroken = true;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => consoleError.mockRestore();
  });

  it("keeps the toolbar, the side pane and the slider", () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.getByTestId("reader-toolbar")).toBeInTheDocument();
    expect(screen.getByTestId("side-panels")).toBeInTheDocument();
    expect(screen.getByTestId("control-slider")).toBeInTheDocument();
  });

  it("does not lay the guidance over the error when no book is open", () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(/Drop a file or folder here/)).not.toBeInTheDocument();
  });

  // Whether a book is a novel is known only once it has loaded.
  it("shows a novel opened after the comic viewer broke", async () => {
    const opened = deferred<Awaited<ReturnType<typeof api.openBook>>>();
    vi.mocked(api.openBook).mockReturnValueOnce(opened.promise);
    const { store } = renderWithProviders(<BookReader />, {
      preloadedState: createBasePreloadedState(),
    });
    let opening: Promise<unknown> | undefined;
    act(() => {
      opening = store.dispatch(openBook({ path: "/books/b.epub", origin: null }));
    });
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();

    await act(async () => {
      opened.resolve({
        isNovel: true,
        entries: [],
        isDirectory: false,
        hasPreviews: false,
        book: null,
        recordError: null,
        historyEpoch: 0,
      });
      await opening;
    });

    expect(screen.getByTestId("novel-reader")).toBeInTheDocument();
    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });

  it("shows the pages again on Try again", async () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });
    comic.isBroken = false;

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByTestId("comic-reader")).toBeInTheDocument();
  });
});
