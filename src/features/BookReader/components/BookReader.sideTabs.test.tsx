import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { setSettings } from "../../Settings/slice";
import BookReader from "./BookReader";

vi.mock("./ControlSlider", () => ({ default: () => <div /> }));
vi.mock("./ReaderToolbar", () => ({ default: () => <div /> }));
vi.mock("./ComicReader", () => ({ default: () => <div /> }));
vi.mock("./FileNavigator/FileNavigator", () => ({ default: () => <div>files panel</div> }));
vi.mock("./ImageEntriesViewer/ImageEntriesViewer", () => ({
  default: () => <div>pages panel</div>,
}));
vi.mock("./HistoryViewer/HistoryViewer", () => ({ default: () => <div>history panel</div> }));
vi.mock("./BookmarkViewer/BookmarkViewer", () => ({ default: () => <div>bookmarks panel</div> }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: vi.fn() }));

const setup = ({ recordsHistory, tabIndex }: { recordsHistory: boolean; tabIndex: number }) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.history.recordReadingHistory = recordsHistory;
  preloadedState.settings.layout.sidePane = { isHidden: false, tabIndex };
  mockSettingsCommands(preloadedState.settings, { stateful: true });
  const { store } = renderWithProviders(<BookReader />, { preloadedState, view: "reader" });
  return {
    store,
    /** Changes the setting as the settings window does: this window receives the new settings. */
    recordHistory: (recordReadingHistory: boolean) => {
      const settings = { ...store.getState().settings, history: { recordReadingHistory } };
      mockSettingsCommands(settings, { stateful: true });
      act(() => {
        store.dispatch(setSettings(settings));
      });
    },
  };
};

const shownPanel = () => screen.getByText(/ panel$/).textContent;
const selectedTab = () => screen.getByRole("tab", { selected: true }).getAttribute("aria-label");

describe("BookReader's side tabs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("stays on Bookmarks when the reading history is turned off and on", async () => {
    const { recordHistory } = setup({ recordsHistory: true, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "Bookmarks" }));
    expect(shownPanel()).toBe("bookmarks panel");

    recordHistory(false);
    expect(shownPanel()).toBe("bookmarks panel");
    expect(selectedTab()).toBe("Bookmarks");

    recordHistory(true);
    expect(shownPanel()).toBe("bookmarks panel");
  });

  it("stays on Bookmarks, opened without the history, when the history is turned on", async () => {
    const { recordHistory } = setup({ recordsHistory: false, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "Bookmarks" }));

    recordHistory(true);

    expect(shownPanel()).toBe("bookmarks panel");
    expect(selectedTab()).toBe("Bookmarks");
  });

  it("shows Files while the History tab it was on is gone, and History once it is back", async () => {
    const { recordHistory } = setup({ recordsHistory: true, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(shownPanel()).toBe("history panel");

    recordHistory(false);
    expect(shownPanel()).toBe("files panel");

    recordHistory(true);
    expect(shownPanel()).toBe("history panel");
  });

  it("switches panels by key past the missing History tab", async () => {
    setup({ recordsHistory: false, tabIndex: 1 });
    act(() => screen.getByRole("tab", { name: "Pages" }).focus());

    await userEvent.keyboard("{Control>}{Tab}{/Control}");
    expect(shownPanel()).toBe("bookmarks panel");

    await userEvent.keyboard("{Control>}{Tab}{/Control}");
    expect(shownPanel()).toBe("files panel");
  });

  it("shows Files for a saved tab that does not exist", () => {
    setup({ recordsHistory: true, tabIndex: 50 });

    expect(shownPanel()).toBe("files panel");
    expect(selectedTab()).toBe("File Navigator");
  });
});
