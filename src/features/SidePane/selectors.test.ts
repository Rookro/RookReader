import { describe, expect, it } from "vitest";
import type { RootState } from "../../store/store";
import { createBasePreloadedState } from "../../test/utils";
import { selectBarsHidden, selectIsSidePaneHidden } from "./selectors";

const stateWith = (
  view: Partial<RootState["view"]>,
  reader: Partial<RootState["reader"]>,
  isHidden = false,
): RootState => {
  const state = createBasePreloadedState();
  Object.assign(state.view, view);
  Object.assign(state.reader, reader);
  state.settings.layout.sidePane.isHidden = isHidden;
  return state;
};

const comic = { entries: ["1.jpg"] };
const fullscreen = { isFullscreen: true };

describe("selectBarsHidden", () => {
  it.each([
    ["a comic in a window", {}, comic, false],
    ["a comic", fullscreen, comic, true],
    ["a novel", fullscreen, { isNovel: true }, true],
    ["a book that is loading", fullscreen, { isLoading: true }, true],
    ["the last book being looked up", fullscreen, { isRestoringLastBook: true }, true],
    ["no book", fullscreen, {}, false],
    ["a comic that failed to open", fullscreen, { loadFailed: true }, false],
    ["a novel that failed to open", fullscreen, { isNovel: true, loadFailed: true }, false],
  ])("full screen with %s", (_, view, reader, expected) => {
    expect(selectBarsHidden(stateWith(view, reader))).toBe(expected);
  });
});

describe("selectIsSidePaneHidden", () => {
  it.each([true, false])("is the saved state in a window (%s)", (isHidden) => {
    const state = stateWith({ isOverlayPanelOpen: true }, comic, isHidden);
    expect(selectIsSidePaneHidden(state)).toBe(isHidden);
  });

  it.each([true, false])("is the panel's own state while the bars are hidden (%s)", (isHidden) => {
    expect(selectIsSidePaneHidden(stateWith(fullscreen, comic, isHidden))).toBe(true);
    const open = { ...fullscreen, isOverlayPanelOpen: true };
    expect(selectIsSidePaneHidden(stateWith(open, comic, isHidden))).toBe(false);
  });

  it("is the saved state in full screen without a book", () => {
    expect(selectIsSidePaneHidden(stateWith(fullscreen, {}, false))).toBe(false);
  });
});
