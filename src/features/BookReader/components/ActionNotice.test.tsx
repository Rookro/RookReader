import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { fullscreenChanged, setActiveView } from "../../MainView/slice";
import { EdgeBarsProvider } from "../EdgeBarsContext";
import { actionNoticeShown } from "../slice";
import ActionNotice from "./ActionNotice";

describe("ActionNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg"];
    preloadedState.view.isFullscreen = true;
    const { store } = renderWithProviders(
      <EdgeBarsProvider>
        <ActionNotice />
      </EdgeBarsProvider>,
      { preloadedState, view: "reader" },
    );
    const run = (action: Parameters<typeof store.dispatch>[0]) =>
      act(() => {
        store.dispatch(action);
      });
    return { run, pass: (ms: number) => act(() => vi.advanceTimersByTime(ms)) };
  };
  const region = () => screen.getByRole("status");
  const point = (clientY: number) =>
    act(() => {
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 500, clientY }));
    });

  it.each([
    ["bookmark-added", "Bookmark added", "BookmarkIcon"],
    ["bookmark-removed", "Bookmark removed", "BookmarkBorderIcon"],
    ["spread", "Two-page spread", "Spread-on"],
    ["single-page", "Single page", "Spread-off"],
    ["spread-shifted", "Spread shifted by one page", "SpreadShift-on"],
    ["spread-reset", "Spread pairing reset", "SpreadShift-off"],
    ["direction-rtl", "Right to left", "ReadingDirection-rtl"],
    ["direction-ltr", "Left to right", "ReadingDirection-ltr"],
  ] as const)("tells %s with the toolbar's icon", (kind, text, icon) => {
    const { run } = setup();
    // There before its text, or screen readers may miss that.
    expect(region()).toBeEmptyDOMElement();
    run(actionNoticeShown(kind));
    expect(region()).toHaveTextContent(new RegExp(`^${text}$`));
    expect(screen.getByTestId(icon)).toBeInTheDocument();
  });

  it("goes after 1.2 s, and starts anew with the next one", () => {
    const { run, pass } = setup();
    run(actionNoticeShown("bookmark-added"));
    pass(1000);
    run(actionNoticeShown("bookmark-added"));
    pass(1199);
    expect(region()).toHaveTextContent("Bookmark added");
    pass(1);
    expect(region()).toBeEmptyDOMElement();
  });

  it("does not come late when the toolbar that showed the change goes", () => {
    const { run, pass } = setup();
    point(0);
    pass(100);
    run(actionNoticeShown("spread"));
    point(500);
    pass(600);
    expect(region()).toBeEmptyDOMElement();
  });

  it.each([
    ["the toolbar comes", () => point(0), () => point(500), 100],
    ["full screen ends", fullscreenChanged(false), fullscreenChanged(true), 0],
    ["the bookshelf is shown", setActiveView("bookshelf"), setActiveView("reader"), 0],
  ] as const)("goes for good as soon as %s", (_, away, back, delay) => {
    const { run, pass } = setup();
    const step = (what: typeof away | typeof back) =>
      typeof what === "function" ? (what as () => void)() : run(what as Parameters<typeof run>[0]);
    run(actionNoticeShown("spread"));
    step(away);
    pass(delay);
    expect(region()).toBeEmptyDOMElement();
    step(back);
    pass(600);
    expect(region()).toBeEmptyDOMElement();
  });
});
