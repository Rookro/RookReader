import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, type RootState, renderWithProviders } from "../../../test/utils";
import { fullscreenChanged, setActiveView } from "../../MainView/slice";
import { EdgeBarsProvider } from "../EdgeBarsContext";
import { actionNoticeShown } from "../slice";
import FullscreenHint from "./FullscreenHint";

describe("FullscreenHint", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = (prepare: (state: RootState) => void = () => {}) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg"];
    prepare(preloadedState);
    const { store } = renderWithProviders(
      <EdgeBarsProvider>
        <FullscreenHint />
      </EdgeBarsProvider>,
      { preloadedState, view: "reader" },
    );
    const run = (action: Parameters<typeof store.dispatch>[0]) =>
      act(() => {
        store.dispatch(action);
      });
    return { run, pass: (ms: number) => act(() => vi.advanceTimersByTime(ms)) };
  };
  const hint = () => screen.queryByRole("status");

  it("tells how to get the bars and how to leave, for 2.5 s at each start", () => {
    const { run, pass } = setup();
    expect(hint()).not.toBeInTheDocument();

    run(fullscreenChanged(true));
    expect(hint()).toHaveTextContent("Move the mouse to the top, bottom or left edge");
    expect(hint()).toHaveTextContent("Exit: F11 / Esc");
    expect(hint()).toHaveStyle({ pointerEvents: "none" });
    pass(2499);
    expect(hint()).toBeInTheDocument();
    pass(1);
    expect(hint()).not.toBeInTheDocument();

    run(fullscreenChanged(false));
    run(fullscreenChanged(true));
    expect(hint()).toBeInTheDocument();
  });

  it("goes as soon as the toolbar comes", () => {
    const { run, pass } = setup();
    run(fullscreenChanged(true));
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 500, clientY: 0 }));
    });
    pass(100);
    expect(hint()).not.toBeInTheDocument();
  });

  it("makes room for what a command tells, but not for what one told in an earlier full screen", () => {
    const { run } = setup();
    run(fullscreenChanged(true));
    run(actionNoticeShown("bookmark-added"));
    expect(hint()).not.toBeInTheDocument();

    run(fullscreenChanged(false));
    run(fullscreenChanged(true));
    expect(hint()).toBeInTheDocument();
  });

  it("goes when full screen ends", () => {
    const { run } = setup();
    run(fullscreenChanged(true));
    run(fullscreenChanged(false));
    expect(hint()).not.toBeInTheDocument();
  });

  it("waits for the reader when full screen starts in the bookshelf, and comes once", () => {
    const { run, pass } = setup((state) => {
      state.view.activeView = "bookshelf";
    });
    run(fullscreenChanged(true));
    pass(5000);
    expect(hint()).not.toBeInTheDocument();

    run(setActiveView("reader"));
    expect(hint()).toBeInTheDocument();
    pass(2500);
    run(setActiveView("bookshelf"));
    run(setActiveView("reader"));
    expect(hint()).not.toBeInTheDocument();
  });

  it("names the key the user chose", () => {
    const own = setup((state) => {
      state.settings.shortcuts.global = { toggleFullscreen: ["Ctrl+Enter"] };
    });
    own.run(fullscreenChanged(true));
    expect(hint()).toHaveTextContent("Exit: Ctrl+Enter / Esc");
  });

  it("names only Esc when the command has no key", () => {
    const { run } = setup((state) => {
      state.settings.shortcuts.global = { toggleFullscreen: [] };
    });
    run(fullscreenChanged(true));
    expect(hint()).toHaveTextContent(/Exit: Esc$/);
  });
});
