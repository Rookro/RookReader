import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setReadingDirection } from "../slice";
import ControlSlider from "./ControlSlider";

describe("ControlSlider", () => {
  it("should render correct index and total entries", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["image1.jpg", "image2.jpg", "image3.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.history = [];
    preloadedState.reader.historyIndex = -1;

    renderWithProviders(<ControlSlider />, { preloadedState });

    const indicator = screen.getByTestId("page-indicator");
    expect(indicator).toHaveTextContent(/^\u200B2 \/ 3$/);
    // A name would be read in place of the number.
    expect(indicator).not.toHaveAttribute("aria-label");
  });

  it("should display 0 / 0 and disable slider when entries are empty", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;
    preloadedState.reader.history = [];
    preloadedState.reader.historyIndex = -1;

    renderWithProviders(<ControlSlider />, { preloadedState });

    expect(screen.getByTestId("page-indicator")).toHaveTextContent("0 / 0");
    const slider = screen.getByRole("slider");
    // MUI Slider becomes disabled when no entries
    expect(slider).toBeDisabled();
  });

  it("should dispatch setImageIndex when slider value changes", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg", "2.jpg", "3.jpg"];
    preloadedState.reader.index = 0;
    preloadedState.reader.history = [];
    preloadedState.reader.historyIndex = -1;

    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });

    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: 2 } });

    expect(store.getState().reader.index).toBe(2);
  });

  // The emotion cache key ("muirtl"/"muiltr") prefixes every class name it emits, so the
  // rendered direction is readable from the slider's class list.
  it.each([
    ["rtl", /muirtl-/],
    ["ltr", /muiltr-/],
  ])(
    "should render the slider %s for a novel, ignoring the comic setting",
    (direction, expected) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.entries = ["1.jpg", "2.jpg"];
      preloadedState.reader.isNovel = true;
      preloadedState.reader.novelDirection = direction as "rtl" | "ltr";
      preloadedState.settings.reader.comic.readingDirection = direction === "rtl" ? "ltr" : "rtl";

      renderWithProviders(<ControlSlider />, { preloadedState });

      expect(screen.getByTestId("control-slider").className).toMatch(expected);
    },
  );
  it("reuses its style cache when the reading direction switches back", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg", "2.jpg"];
    preloadedState.reader.readingDirection = "rtl";
    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = () => screen.getByTestId("control-slider");
    const rtlStyles = () => document.head.querySelectorAll('style[data-emotion^="muirtl"]').length;
    const before = rtlStyles();
    expect(before).toBeGreaterThan(0);

    act(() => {
      store.dispatch(setReadingDirection("ltr"));
    });
    expect(slider().className).toMatch(/muiltr-/);
    act(() => {
      store.dispatch(setReadingDirection("rtl"));
    });
    expect(slider().className).toMatch(/muirtl-/);

    expect(rtlStyles()).toBe(before);
  });

  it("keeps focus on the slider during keyboard adjustment", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg", "2.jpg", "3.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.readingDirection = "ltr";

    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = screen.getByRole("slider");
    act(() => {
      slider.focus();
    });

    fireEvent.keyDown(slider, { key: "ArrowRight" });

    expect(store.getState().reader.index).toBe(2);
    expect(slider).toHaveFocus();
  });

  it("is left with Esc, so that the page keys work again", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg", "2.jpg", "3.jpg"];
    renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = screen.getByRole("slider");
    act(() => {
      slider.focus();
    });

    // fireEvent answers false for a prevented event.
    expect(fireEvent.keyDown(slider, { key: "Escape", shiftKey: true })).toBe(true);
    expect(slider).toHaveFocus();
    expect(fireEvent.keyDown(slider, { key: "Escape" })).toBe(false);
    expect(document.body).toHaveFocus();
  });

  it("blurs the slider after a pointer drag commit", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["1.jpg", "2.jpg", "3.jpg"];
    preloadedState.reader.index = 0;
    preloadedState.reader.readingDirection = "ltr";

    renderWithProviders(<ControlSlider />, { preloadedState });
    const root = screen.getByTestId("control-slider");
    const slider = screen.getByRole("slider");
    root.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 100,
        height: 20,
        right: 100,
        bottom: 20,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    // jsdom does not implement Pointer Events capture methods queried by MUI's useSlider.
    root.hasPointerCapture = () => false;
    root.setPointerCapture = () => {};
    root.releasePointerCapture = () => {};
    act(() => {
      slider.focus();
    });
    expect(slider).toHaveFocus();

    fireEvent.pointerDown(root, { button: 0, pointerId: 1, clientX: 50 });
    fireEvent.pointerUp(document, { pointerId: 1, clientX: 50 });

    expect(slider).not.toHaveFocus();
  });

  it.each([
    ["rtl", "ArrowLeft"],
    ["rtl", "ArrowUp"],
    ["ltr", "ArrowRight"],
    ["ltr", "ArrowUp"],
  ] as const)("steps past a displayed two-page spread on %s %s", (direction, key) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["0.jpg", "1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.readingDirection = direction;
    preloadedState.reader.isSpreadDisplayed = true;

    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = screen.getByRole("slider");
    act(() => {
      slider.focus();
    });

    fireEvent.keyDown(slider, { key });

    expect(store.getState().reader.index).toBe(3);
    expect(slider).toHaveFocus();
  });

  it("does not advance past the last displayed spread on keyboard increment", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["0.jpg", "1.jpg", "2.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.readingDirection = "rtl";
    preloadedState.reader.isSpreadDisplayed = true;

    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = screen.getByRole("slider");
    act(() => {
      slider.focus();
    });

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    fireEvent.keyDown(slider, { key: "ArrowUp" });

    expect(store.getState().reader.index).toBe(1);
    expect(slider).toHaveFocus();
  });

  it("keeps single-page stepping when no spread is displayed and exact values on non-key changes", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["0.jpg", "1.jpg", "2.jpg", "3.jpg"];
    preloadedState.reader.index = 0;
    preloadedState.reader.readingDirection = "rtl";
    preloadedState.reader.isSpreadDisplayed = false;

    const { store } = renderWithProviders(<ControlSlider />, { preloadedState });
    const slider = screen.getByRole("slider");
    act(() => {
      slider.focus();
    });

    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(store.getState().reader.index).toBe(1);

    // Non-keyboard changes (e.g. pointer drag / direct change) pass the exact target page through.
    fireEvent.change(slider, { target: { value: 2 } });
    expect(store.getState().reader.index).toBe(2);
  });
});
