import { act, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPageThumbnail } from "../../../bindings/binaryApi";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { CommandError, ErrorCode } from "../../../types/Error";
import { setActiveView } from "../../MainView/slice";
import { setSidePane } from "../../Settings/slice";
import PagePicture from "./PagePicture";

const state = (isHidden = false) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.history = ["book.zip"];
  preloadedState.reader.historyIndex = 0;
  // A new array each time: another opening of the book.
  preloadedState.reader.entries = ["p0.jpg", "p1.jpg", "p2.jpg"];
  preloadedState.settings.layout.sidePane = { isHidden, tabIndex: 1 };
  return preloadedState;
};
const image = () => document.querySelector("img");
const settle = () => act(async () => {});

describe("PagePicture", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Settles: the app's one store waits for an answer before it asks again.
    vi.mocked(getPageThumbnail).mockResolvedValue(new ArrayBuffer(12));
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:page"),
      revokeObjectURL: vi.fn(),
    });
  });

  it("shows a plain box, then the image", async () => {
    let answer = (_: ArrayBuffer) => {};
    vi.mocked(getPageThumbnail).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    renderWithProviders(<PagePicture index={1} />, { preloadedState: state() });
    await settle();
    expect(getPageThumbnail).toHaveBeenCalledWith("book.zip", "p1.jpg");
    expect(image()).toBeNull();
    expect(screen.queryByTestId("BrokenImageIcon")).not.toBeInTheDocument();

    await act(async () => answer(new ArrayBuffer(12)));
    expect(image()).toHaveAttribute("src", "blob:page");
    expect(image()).toHaveAttribute("alt", "");
    expect(image()).toHaveAttribute("draggable", "false");
  });

  it("shows that the image could not be made", async () => {
    vi.mocked(getPageThumbnail).mockRejectedValue(new CommandError(ErrorCode.image, "broken"));
    renderWithProviders(<PagePicture index={1} />, { preloadedState: state() });

    expect(await screen.findByTestId("BrokenImageIcon")).toBeInTheDocument();
  });

  it("asks for nothing while the side pane is hidden", async () => {
    const { store } = renderWithProviders(<PagePicture index={1} />, {
      preloadedState: state(true),
    });
    await settle();
    expect(getPageThumbnail).not.toHaveBeenCalled();

    await act(async () => {
      store.dispatch(setSidePane({ isHidden: false, tabIndex: 1 }));
    });
    expect(getPageThumbnail).toHaveBeenCalledTimes(1);
  });

  it("asks for nothing while the bookshelf is shown", async () => {
    const preloadedState = state();
    preloadedState.view.activeView = "bookshelf";
    const { store } = renderWithProviders(<PagePicture index={1} />, {
      preloadedState,
      view: "reader",
    });
    await settle();
    expect(getPageThumbnail).not.toHaveBeenCalled();

    await act(async () => {
      store.dispatch(setActiveView("reader"));
    });
    expect(getPageThumbnail).toHaveBeenCalledTimes(1);
  });

  it("shows the broken picture for a page the book does not have", async () => {
    renderWithProviders(<PagePicture index={99} />, { preloadedState: state() });
    await settle();

    expect(getPageThumbnail).not.toHaveBeenCalled();
    expect(screen.getByTestId("BrokenImageIcon")).toBeInTheDocument();
  });

  it("shows the plain box while the pages of the book are not known", async () => {
    const preloadedState = state();
    preloadedState.reader.entries = [];
    renderWithProviders(<PagePicture index={0} />, { preloadedState });
    await settle();

    expect(getPageThumbnail).not.toHaveBeenCalled();
    expect(screen.queryByTestId("BrokenImageIcon")).not.toBeInTheDocument();
  });

  it("asks once in strict mode", async () => {
    renderWithProviders(
      <StrictMode>
        <PagePicture index={1} />
      </StrictMode>,
      { preloadedState: state() },
    );
    await settle();

    expect(getPageThumbnail).toHaveBeenCalledTimes(1);
    expect(image()).toHaveAttribute("src", "blob:page");
  });
});
