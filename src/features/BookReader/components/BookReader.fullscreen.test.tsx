import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { getImage } from "../../../bindings/binaryApi";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  type RootState,
  renderWithProviders,
} from "../../../test/utils";
import { fullscreenChanged, setActiveView } from "../../MainView/slice";
import { bookPathOpened } from "../slice";
import BookReader from "./BookReader";

vi.mock("./FileNavigator/FileNavigator", () => ({
  default: () => <input aria-label="files panel" />,
}));
vi.mock("./ImageEntriesViewer/ImageEntriesViewer", () => ({ default: () => <div>pages</div> }));
vi.mock("./HistoryViewer/HistoryViewer", () => ({ default: () => <div /> }));
vi.mock("./BookmarkViewer/BookmarkViewer", () => ({ default: () => <div /> }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: vi.fn() }));

/** A page as the backend sends it: a 100 x 200 header and one byte of data. */
const pageBuffer = () => {
  const buffer = new ArrayBuffer(9);
  const view = new DataView(buffer);
  view.setUint32(0, 100);
  view.setUint32(4, 200);
  return buffer;
};

type Bar = "top" | "bottom" | "left" | "panel";
const bar = (edge: Bar) => screen.getByTestId(`edge-bar-${edge}`);
const isOff = (edge: Bar) => /translate/.test(getComputedStyle(bar(edge)).transform);
/** The bars that are on the screen. */
const shownBars = () =>
  (["top", "bottom", "left", "panel"] as const).filter((edge) => !isOff(edge));

const point = (clientX: number, clientY: number, init: PointerEventInit = {}) =>
  fireEvent(
    window,
    new PointerEvent("pointermove", {
      clientX,
      clientY,
      ...init,
    }),
  );
const wait = (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
/** Rests the pointer at a point until a bar there has come. */
const rest = async (clientX: number, clientY: number) => {
  point(clientX, clientY);
  await wait(130);
};
const leave = async () => {
  point(500, 400);
  await wait(430);
};

const setup = async ({ prepare = () => {} }: { prepare?: (state: RootState) => void } = {}) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.history = ["/books/a.zip"];
  preloadedState.reader.historyIndex = 0;
  preloadedState.reader.entries = ["p1", "p2", "p3", "p4"];
  preloadedState.settings.reader.comic.enableSpread = false;
  prepare(preloadedState);
  mockSettingsCommands(preloadedState.settings, { stateful: true });
  const { store } = renderWithProviders(<BookReader />, { preloadedState, view: "reader" });
  if (preloadedState.reader.entries.length > 0) {
    await screen.findByRole("img");
  }
  const setFullscreen = (isFullscreen: boolean) =>
    act(() => {
      store.dispatch(fullscreenChanged(isFullscreen));
    });
  return { store, setFullscreen };
};

describe("BookReader in full screen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // jsdom lays nothing out; the reader measures a zero box and would never load a page.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    vi.mocked(getImage).mockResolvedValue(pageBuffer());
    vi.mocked(api.openBook).mockResolvedValue({
      entries: ["q1", "q2"],
      isDirectory: false,
      isNovel: false,
      hasPreviews: false,
      book: null,
      recordError: null,
      historyEpoch: 0,
    });
    URL.createObjectURL = vi.fn(() => "blob:page");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows only the page, and each bar at its own edge", async () => {
    const { setFullscreen } = await setup();
    expect(shownBars()).toEqual(["top", "bottom", "left", "panel"]);

    setFullscreen(true);
    expect(shownBars()).toEqual([]);

    await rest(500, 0);
    expect(shownBars()).toEqual(["top"]);
    await leave();
    await rest(500, window.innerHeight - 1);
    expect(shownBars()).toEqual(["bottom"]);
    await leave();
    await rest(0, 400);
    expect(shownBars()).toEqual(["left"]);
    await leave();
    expect(shownBars()).toEqual([]);

    setFullscreen(false);
    expect(shownBars()).toEqual(["top", "bottom", "left", "panel"]);
  });

  it("opens a panel with its tab, keeps it, and closes it with a click that turns no page", async () => {
    const { store, setFullscreen } = await setup({
      prepare: (state) => {
        state.settings.layout.sidePane = { isHidden: true, tabIndex: 0 };
      },
    });
    setFullscreen(true);
    await rest(0, 400);

    await userEvent.click(screen.getByRole("tab", { name: "Pages" }));
    await leave();
    expect(shownBars()).toEqual(["left", "panel"]);
    expect(screen.getByText("pages")).toBeInTheDocument();

    const page = screen.getByTestId("comic-reader-area");
    fireEvent.click(page);
    await leave();
    expect(shownBars()).toEqual([]);
    expect(store.getState().reader.index).toBe(0);
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(true);

    fireEvent.click(page);
    await waitFor(() => expect(store.getState().reader.index).toBe(1));
  });

  it("keeps the page and the panel as they are on the way in and out", async () => {
    const { setFullscreen } = await setup();
    const page = screen.getByTestId("comic-reader-area");
    const panel = screen.getByRole("textbox", { name: "files panel" });

    setFullscreen(true);
    await userEvent.keyboard("p");
    expect(screen.getByRole("textbox", { name: "files panel" })).toBe(panel);
    setFullscreen(false);

    expect(screen.getByTestId("comic-reader-area")).toBe(page);
    expect(screen.getByRole("textbox", { name: "files panel" })).toBe(panel);
  });

  it("gives the panel the width it has in the window, also when it was closed at the start", async () => {
    localStorage.setItem("book-reader-left-pane-sizes", JSON.stringify([456, 700]));
    const { setFullscreen } = await setup({
      prepare: (state) => {
        state.settings.layout.sidePane.isHidden = true;
      },
    });
    setFullscreen(true);

    expect(screen.getByTestId("book-reader").style.getPropertyValue("--side-panel-width")).toBe(
      "456px",
    );
    expect(localStorage.getItem("book-reader-left-pane-sizes")).toBe("[456,700]");
  });

  it("keeps the slider while it is dragged, and hides it after a release far from it", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    await rest(500, window.innerHeight - 1);

    point(500, 300, { buttons: 1 });
    await wait(450);
    expect(shownBars()).toEqual(["bottom"]);

    fireEvent(window, new PointerEvent("pointerup", { clientX: 500, clientY: 300 }));
    await wait(430);
    expect(shownBars()).toEqual([]);
  });

  it("brings no bar for a press at the edge, and hides one when the pointer leaves the window", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    point(500, 0);
    fireEvent(window, new PointerEvent("pointerdown", { clientX: 500, clientY: 0, buttons: 1 }));
    fireEvent(window, new PointerEvent("pointerup", { clientX: 500, clientY: 0 }));
    await wait(130);
    expect(shownBars()).toEqual([]);

    point(500, 400);
    await rest(500, 1);
    expect(shownBars()).toEqual(["top"]);
    fireEvent.mouseLeave(document.documentElement);
    await wait(430);
    expect(shownBars()).toEqual([]);
  });

  it("brings no bar for clicks at the edge where the pointer rested as full screen began", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    const at = { clientX: 0, clientY: 400 };
    fireEvent(window, new PointerEvent("pointerdown", { ...at, buttons: 1 }));
    fireEvent(window, new PointerEvent("pointerup", at));
    await wait(130);
    expect(shownBars()).toEqual([]);
  });

  it("shows the toolbar while the title box is edited", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    const title = screen.getByRole("textbox", { name: "Path of the book" });

    act(() => title.focus());
    expect(shownBars()).toEqual(["top"]);
    await leave();
    expect(shownBars()).toEqual(["top"]);

    act(() => title.blur());
    await wait(430);
    expect(shownBars()).toEqual([]);
  });

  it("hides the toolbar after a path was entered in it, which replaces the title box", async () => {
    const { store, setFullscreen } = await setup();
    setFullscreen(true);
    const title = screen.getByRole("textbox", { name: "Path of the book" });
    act(() => title.focus());
    expect(shownBars()).toEqual(["top"]);

    fireEvent.change(title, { target: { value: "/books/b.zip" } });
    const user = userEvent.setup();
    await user.keyboard("{Enter>}");
    await waitFor(() => expect(title).not.toBeInTheDocument());
    await user.keyboard("{/Enter}");
    await wait(430);
    expect(store.getState().reader.entries).toEqual(["q1", "q2"]);
    expect(shownBars()).toEqual([]);
  });

  it("hides the toolbar when the title box in use goes without a key, once the pointer moves", async () => {
    const { store, setFullscreen } = await setup();
    setFullscreen(true);
    const title = screen.getByRole("textbox", { name: "Path of the book" });
    act(() => title.focus());

    act(() => {
      store.dispatch(bookPathOpened({ path: "/books/b.zip", origin: null }));
    });
    expect(title).not.toBeInTheDocument();
    await leave();
    expect(shownBars()).toEqual([]);
  });

  it("keeps the slider's bar while a page number is typed, whose keys are no commands", async () => {
    const user = userEvent.setup();
    const { store, setFullscreen } = await setup();
    setFullscreen(true);
    await rest(500, window.innerHeight - 1);
    const number = screen.getByRole("textbox", { name: "Page number (1 to 4)" });
    act(() => number.focus());
    await leave();
    expect(shownBars()).toEqual(["bottom"]);

    await user.keyboard(" bs3");
    expect(number).toHaveValue(" bs3");
    expect(store.getState().reader.index).toBe(0);
    expect(store.getState().settings.reader.comic.enableSpread).toBe(false);
    await user.keyboard("{Escape}");
    expect(store.getState().view.isFullscreen).toBe(true);
    await leave();
    expect(shownBars()).toEqual([]);

    act(() => number.focus());
    await user.keyboard("3{Enter}");
    expect(store.getState().reader.index).toBe(2);
    await leave();
    expect(shownBars()).toEqual([]);
  });

  it.each([true, false])(
    "drops a page number being typed when full screen turns %s",
    async (to) => {
      const user = userEvent.setup();
      const { store, setFullscreen } = await setup();
      setFullscreen(!to);
      const number = screen.getByRole("textbox", { name: "Page number (1 to 4)" });
      act(() => number.focus());
      await user.keyboard("3");
      setFullscreen(to);
      expect(number).not.toHaveFocus();
      expect(store.getState().reader.index).toBe(0);
      expect(screen.getByTestId("page-indicator")).toHaveTextContent("1 / 4");
    },
  );

  it("hides the toolbar when the button the keyboard is on becomes disabled", async () => {
    const { store, setFullscreen } = await setup({
      prepare: (state) => {
        state.reader.history = ["/books/a.zip", "/books/b.zip"];
        state.reader.historyIndex = 1;
        state.reader.originHistory = [null, null];
      },
    });
    setFullscreen(true);
    const back = screen.getByRole("button", { name: "Back" });
    const matches = back.matches.bind(back);
    vi.spyOn(back, "matches").mockImplementation((s) => s === ":focus-visible" || matches(s));
    act(() => back.focus());
    expect(shownBars()).toEqual(["top"]);

    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(store.getState().reader.historyIndex).toBe(0));
    expect(back).toBeDisabled();
    point(500, 400);
    await wait(430);
    expect(store.getState().reader.entries).toEqual(["q1", "q2"]);
    expect(shownBars()).toEqual([]);
  });

  it("does not keep the toolbar for the button a mouse has pressed", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    await rest(500, 0);
    const button = screen.getByRole("button", { name: "Exit full screen" });
    vi.spyOn(button, "matches").mockReturnValue(false);

    act(() => button.focus());
    expect(button).toHaveFocus();
    await leave();
    expect(shownBars()).toEqual([]);
  });

  it("does not keep the slider that a quick click gave the focus", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    await rest(500, window.innerHeight - 1);
    const slider = screen.getByRole("slider");
    vi.spyOn(slider, "matches").mockReturnValue(false);

    act(() => slider.focus());
    expect(slider).toHaveFocus();
    await leave();
    expect(shownBars()).toEqual([]);
  });

  it("brings no bar behind an open dialog", async () => {
    const { setFullscreen } = await setup();
    setFullscreen(true);
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    await rest(500, 0);
    expect(shownBars()).toEqual([]);

    dialog.remove();
    await rest(500, 0);
    expect(shownBars()).toEqual(["top"]);
  });

  it("takes the focus out of the bars it hides", async () => {
    const { setFullscreen } = await setup();
    const title = screen.getByRole("textbox", { name: "Path of the book" });
    act(() => title.focus());

    setFullscreen(true);
    expect(title).not.toHaveFocus();
    expect(shownBars()).toEqual([]);
  });

  it("forgets the panel and the bars on the way to the bookshelf", async () => {
    const { store, setFullscreen } = await setup();
    setFullscreen(true);
    await rest(500, 0);
    await userEvent.keyboard("p");
    expect(shownBars()).toEqual(["top", "left", "panel"]);

    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });
    act(() => {
      store.dispatch(setActiveView("reader"));
    });
    expect(shownBars()).toEqual([]);
  });

  it("hides nothing without a book", async () => {
    const { setFullscreen } = await setup({
      prepare: (state) => {
        state.reader.entries = [];
      },
    });
    setFullscreen(true);
    expect(shownBars()).toEqual(["top", "bottom", "left", "panel"]);
  });

  it("does not open the panel again after a book that failed to open", async () => {
    const { store, setFullscreen } = await setup();
    setFullscreen(true);
    await userEvent.keyboard("p");

    const load = (type: "pending" | "rejected") =>
      act(() => {
        store.dispatch({
          type: `reader/loadBook/${type}`,
          meta: { requestId: "1", arg: "/books/a.zip" },
          error: {},
        });
      });
    load("pending");
    load("rejected");
    expect(shownBars()).toEqual(["top", "bottom", "left", "panel"]);

    load("pending");
    expect(shownBars()).toEqual([]);
  });

  it("closes the panel with a click while a book loads", async () => {
    const { setFullscreen } = await setup({
      prepare: (state) => {
        state.reader.isLoading = true;
      },
    });
    setFullscreen(true);
    await userEvent.keyboard("p");
    expect(shownBars()).toEqual(["left", "panel"]);

    fireEvent.click(screen.getByTestId("book-loading"));
    await leave();
    expect(shownBars()).toEqual([]);
  });
});
