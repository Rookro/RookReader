import { getCurrentWindow } from "@tauri-apps/api/window";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { api } from "../../../bindings/api";
import { mockLog, mockTauri } from "../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
  testI18n,
} from "../../../test/utils";
import SettingsView from "./SettingsView";

describe("SettingsView", () => {
  const user = userEvent.setup();
  let onFocus: ((e: { payload: boolean }) => void) | undefined;
  let close: ReturnType<typeof vi.fn>;
  let focusSpy: MockInstance<(options?: FocusOptions) => void>;

  const focusCallsOn = (element: Element) =>
    focusSpy.mock.calls.filter((_, index) => focusSpy.mock.instances[index] === element);

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    focusSpy = vi.spyOn(HTMLElement.prototype, "focus");
    onFocus = undefined;
    close = vi.fn(() => Promise.resolve());
    vi.mocked(getCurrentWindow).mockReturnValue({
      close,
      onFocusChanged: vi.fn((cb) => {
        onFocus = cb;
        return Promise.resolve(() => {});
      }),
    } as unknown as ReturnType<typeof getCurrentWindow>);
  });

  afterEach(() => {
    focusSpy.mockRestore();
    window.location.hash = "";
  });

  const renderSettings = () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";
    return renderWithProviders(<SettingsView />, { preloadedState });
  };

  it("should render all tabs", () => {
    renderWithProviders(<SettingsView />);

    expect(screen.getByRole("tab", { name: /General/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Bookshelf/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /File Navigator/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Reader/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Shortcuts/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Rendering/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Developer/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /About/i })).toBeInTheDocument();
  });

  it("gives each tab an icon that is not part of its name", () => {
    renderWithProviders(<SettingsView />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(8);
    for (const tab of tabs) {
      const icons = tab.querySelectorAll("svg");
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    }
    expect(screen.getByRole("tab", { name: "General" })).toBeInTheDocument();
  });

  it("has short tab names in Japanese and keeps the full page heading", async () => {
    await testI18n.changeLanguage("ja-JP");
    try {
      renderWithProviders(<SettingsView />);

      expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
        "一般",
        "本棚",
        "ファイルナビゲーター",
        "リーダー",
        "ショートカット",
        "表示・パフォーマンス",
        "開発者向け",
        "このアプリについて",
      ]);
      expect(screen.getByRole("heading", { name: "一般設定" })).toBeInTheDocument();
    } finally {
      await testI18n.changeLanguage("en-US");
    }
  });

  it("should switch content when a tab is clicked", async () => {
    renderWithProviders(<SettingsView />);

    // Initially showing General settings
    expect(screen.getByText(/General Settings/i)).toBeInTheDocument();

    // Click on Developer tab
    const devTab = screen.getByRole("tab", { name: /Developer/i });
    await user.click(devTab);

    // Should now show Developer settings title
    expect(screen.getByText(/Developer Settings/i)).toBeInTheDocument();
  });

  it("focuses the selected tab without the keyboard highlight when opened with the mouse", () => {
    renderWithProviders(<SettingsView />);
    const generalTab = screen.getByRole("tab", { name: /General/i });
    expect(generalTab).toHaveFocus();
    expect(focusCallsOn(generalTab)).toEqual([[{ focusVisible: false }]]);
  });

  it("focuses the selected tab with the keyboard highlight when opened from the keyboard", () => {
    window.location.hash = "#/settings?keyboard=1";
    renderWithProviders(<SettingsView />);
    const generalTab = screen.getByRole("tab", { name: /General/i });
    expect(generalTab).toHaveFocus();
    expect(focusCallsOn(generalTab)).toEqual([[{ focusVisible: true }]]);
  });

  it("shows a tab when the arrow keys move to it", async () => {
    renderWithProviders(<SettingsView />);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("tab", { name: /Bookshelf/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText(/Bookshelf Settings/i)).toBeInTheDocument();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: /About/i })).toHaveAttribute("aria-selected", "true");
  });

  it("links each tab to its panel", () => {
    renderWithProviders(<SettingsView />);
    const tab = screen.getByRole("tab", { name: /General/i });
    const panel = screen.getByRole("tabpanel");
    expect(tab).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveAttribute("aria-labelledby", tab.id);
    expect(screen.getByRole("tablist")).toHaveAccessibleName("Settings sections");
  });

  it.each([
    "General",
    "Bookshelf",
    "File Navigator",
    "Reader",
    "Shortcuts",
    "Rendering & Performance",
    "Developer",
    "About",
  ])("gives every control of the %s tab a name", async (tab) => {
    renderSettings();
    await user.click(screen.getByRole("tab", { name: tab }));

    const panel = within(screen.getByRole("tabpanel"));
    const controls = ["combobox", "switch", "textbox", "group", "button"].flatMap((role) =>
      panel.queryAllByRole(role),
    );
    expect(controls).not.toHaveLength(0);
    for (const control of controls) {
      expect(control).toHaveAccessibleName();
    }
  });

  it("focuses the selected tab when the window is focused with nothing focused", async () => {
    window.location.hash = "#/settings?keyboard=1";
    renderWithProviders(<SettingsView />);
    const bookshelfTab = screen.getByRole("tab", { name: /Bookshelf/i });
    await user.click(bookshelfTab);
    await waitFor(() => expect(onFocus).toBeDefined());
    (document.activeElement as HTMLElement).blur();
    focusSpy.mockClear();
    act(() => onFocus?.({ payload: true }));
    expect(bookshelfTab).toHaveFocus();
    expect(bookshelfTab).toHaveAttribute("aria-selected", "true");
    expect(focusCallsOn(bookshelfTab)).toEqual([[{ focusVisible: false }]]);
  });

  it("keeps the focus where it was when the window is focused again", async () => {
    renderWithProviders(<SettingsView />);
    await waitFor(() => expect(onFocus).toBeDefined());
    const field = screen.getAllByRole("combobox")[0];
    field.focus();
    expect(field).toHaveFocus();
    act(() => onFocus?.({ payload: true }));
    expect(field).toHaveFocus();
  });

  describe("window keyboard shortcuts", () => {
    it("switches tabs with Ctrl+Tab and Ctrl+Shift+Tab and wraps at the ends", () => {
      renderSettings();

      fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
      expect(screen.getByRole("tab", { name: /Bookshelf/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      fireEvent.keyDown(window, { key: "Tab", ctrlKey: true, shiftKey: true });
      expect(screen.getByRole("tab", { name: /General/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      fireEvent.keyDown(window, { key: "Tab", ctrlKey: true, shiftKey: true });
      expect(screen.getByRole("tab", { name: /About/i })).toHaveAttribute("aria-selected", "true");

      fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
      expect(screen.getByRole("tab", { name: /General/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });

    it("moves focus to the newly selected tab when Ctrl+Tab is pressed from inside a panel", () => {
      renderSettings();
      const field = screen.getAllByRole("combobox")[0];
      field.focus();
      expect(field).toHaveFocus();
      focusSpy.mockClear();

      fireEvent.keyDown(field, { key: "Tab", ctrlKey: true });

      const bookshelfTab = screen.getByRole("tab", { name: /Bookshelf/i });
      expect(bookshelfTab).toHaveAttribute("aria-selected", "true");
      expect(bookshelfTab).toHaveFocus();
      const tabCalls = focusCallsOn(bookshelfTab);
      expect(tabCalls).toHaveLength(1);
      expect(tabCalls[0][0]).toBeUndefined();
    });

    it("saves an edited home folder on first Esc and closes on second Esc", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /File Navigator/i }));
      const input = await screen.findByDisplayValue("/saved/path");
      await user.type(input, "2");

      await user.keyboard("{Escape}");
      expect(close).not.toHaveBeenCalled();
      expect(input).toHaveFocus();
      await waitFor(() => {
        expect(store.getState().settings.fileNavigator.homeDirectory).toBe("/saved/path2");
      });

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
    });

    it("refuses a home folder that is not a full path on first Esc and closes on second Esc", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /File Navigator/i }));
      const input = await screen.findByDisplayValue("/saved/path");
      await user.clear(input);
      await user.type(input, "books");

      await user.keyboard("{Escape}");
      expect(await screen.findByText('"Home folder" must be a full path.')).toBeInTheDocument();
      expect(close).not.toHaveBeenCalled();

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
      expect(store.getState().settings.fileNavigator.homeDirectory).toBe("/saved/path");
    });

    it("saves an edited number field on first Esc and closes on second Esc", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /Reader/i }));
      const fontSizeRow = screen.getByText("Font size").closest("li");
      expect(fontSizeRow).not.toBeNull();
      const input = within(fontSizeRow as HTMLElement).getByRole("textbox");
      await user.clear(input);
      await user.type(input, "20");

      await user.keyboard("{Escape}");
      expect(close).not.toHaveBeenCalled();
      expect(input).toHaveFocus();
      await waitFor(() => {
        expect(store.getState().settings.reader.novel.fontSize).toBe(20);
      });

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
    });

    it("closes an open Select menu on Esc, then closes the window on the next Esc", async () => {
      renderSettings();
      const initialViewRow = screen.getByText("Initial view on startup").closest("li");
      expect(initialViewRow).not.toBeNull();
      const selectButton = within(initialViewRow as HTMLElement).getByRole("combobox");
      await user.click(selectButton);
      expect(screen.getByRole("listbox")).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(close).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
    });

    it("closes an open Autocomplete popup on Esc, then closes the window on the second Esc", async () => {
      vi.mocked(api.getFonts).mockResolvedValue(["Arial", "Georgia"]);
      renderSettings();
      const fontRow = screen.getByText("Font family").closest("li");
      expect(fontRow).not.toBeNull();
      const input = within(fontRow as HTMLElement).getByRole("combobox");
      await waitFor(() => expect(api.getFonts).toHaveBeenCalled());

      await user.click(input);
      await user.clear(input);
      await user.type(input, "Geo");
      expect(screen.getByRole("listbox")).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(close).not.toHaveBeenCalled();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
    });

    it("closes the window on a single Esc after selecting an Autocomplete option", async () => {
      vi.mocked(api.getFonts).mockResolvedValue(["Arial", "Georgia"]);
      renderSettings();
      const fontRow = screen.getByText("Font family").closest("li");
      expect(fontRow).not.toBeNull();
      const input = within(fontRow as HTMLElement).getByRole("combobox");
      await waitFor(() => expect(api.getFonts).toHaveBeenCalled());

      await user.click(input);
      await user.keyboard("{ArrowDown}{Enter}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(close).toHaveBeenCalledOnce();
    });

    it("closes a confirmation Dialog on Esc without closing the window", async () => {
      renderSettings();
      await user.click(screen.getByRole("tab", { name: /Reader/i }));
      await user.click(screen.getByRole("button", { name: /Clear all/i }));
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(close).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("ignores Esc during IME composition on edited and unchanged fields", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /File Navigator/i }));
      const input = await screen.findByDisplayValue("/saved/path");

      fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
      expect(close).not.toHaveBeenCalled();

      await user.type(input, "2");
      mockTauri.invoke.mockClear();
      fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
      expect(close).not.toHaveBeenCalled();
      expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
      expect(store.getState().settings.fileNavigator.homeDirectory).toBe("/saved/path");
    });

    it("closes immediately on Ctrl+W even with a pending edit", async () => {
      renderSettings();
      await user.click(screen.getByRole("tab", { name: /File Navigator/i }));
      const input = await screen.findByDisplayValue("/saved/path");
      await user.type(input, "2");
      mockTauri.invoke.mockClear();

      fireEvent.keyDown(input, { key: "w", ctrlKey: true });
      expect(close).toHaveBeenCalledOnce();
      expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
    });

    it("logs an error when closing the window fails", async () => {
      close.mockRejectedValueOnce(new Error("close failed"));
      renderSettings();

      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(mockLog.error).toHaveBeenCalledWith(expect.stringContaining("close failed"));
      });
    });

    it("unlistens if unmounted before onFocusChanged resolves and ignores focus loss", async () => {
      let resolveListen: ((unlisten: () => void) => void) | undefined;
      const unlisten = vi.fn();
      vi.mocked(getCurrentWindow).mockReturnValue({
        close,
        onFocusChanged: vi.fn((cb) => {
          onFocus = cb;
          return new Promise<() => void>((resolve) => {
            resolveListen = resolve;
          });
        }),
      } as unknown as ReturnType<typeof getCurrentWindow>);

      const { unmount } = renderSettings();
      (document.activeElement as HTMLElement).blur();
      act(() => onFocus?.({ payload: false }));
      expect(document.activeElement).toBe(document.body);

      unmount();
      await act(async () => {
        resolveListen?.(unlisten);
      });
      expect(unlisten).toHaveBeenCalledOnce();
    });

    it("logs an error when subscribing to window focus changes fails", async () => {
      vi.mocked(getCurrentWindow).mockReturnValue({
        close,
        onFocusChanged: vi.fn(() => Promise.reject(new Error("listen failed"))),
      } as unknown as ReturnType<typeof getCurrentWindow>);

      renderSettings();

      await waitFor(() => {
        expect(mockLog.error).toHaveBeenCalledWith(expect.stringContaining("listen failed"));
      });
    });

    it("saves an edited home folder when Ctrl+Tab switches to the next tab", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /File Navigator/i }));
      const input = await screen.findByDisplayValue("/saved/path");
      await user.type(input, "2");
      mockTauri.invoke.mockClear();

      fireEvent.keyDown(input, { key: "Tab", ctrlKey: true });

      const readerTab = screen.getByRole("tab", { name: /Reader/i });
      expect(readerTab).toHaveAttribute("aria-selected", "true");
      expect(readerTab).toHaveFocus();
      await waitFor(() => {
        expect(store.getState().settings.fileNavigator.homeDirectory).toBe("/saved/path2");
      });
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { fileNavigator: { homeDirectory: "/saved/path2" } },
      });
    });

    it("saves an edited number field when Ctrl+Tab switches to the next tab", async () => {
      const { store } = renderSettings();
      await user.click(screen.getByRole("tab", { name: /Reader/i }));
      const fontSizeRow = screen.getByText("Font size").closest("li");
      expect(fontSizeRow).not.toBeNull();
      const input = within(fontSizeRow as HTMLElement).getByRole("textbox");
      await user.clear(input);
      await user.type(input, "20");
      mockTauri.invoke.mockClear();

      fireEvent.keyDown(input, { key: "Tab", ctrlKey: true });

      const shortcutsTab = screen.getByRole("tab", { name: /Shortcuts/i });
      expect(shortcutsTab).toHaveAttribute("aria-selected", "true");
      expect(shortcutsTab).toHaveFocus();
      await waitFor(() => {
        expect(store.getState().settings.reader.novel.fontSize).toBe(20);
      });
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { novel: { fontSize: 20 } } },
      });
    });

    it("keeps focus inside the General panel and keeps General selected when changing Language", async () => {
      try {
        renderSettings();
        const languageRow = screen.getByText("Language").closest("li");
        expect(languageRow).not.toBeNull();
        const selectButton = within(languageRow as HTMLElement).getByRole("combobox");
        selectButton.focus();
        expect(selectButton).toHaveFocus();

        await user.keyboard("{Enter}");
        expect(await screen.findByRole("listbox")).toBeInTheDocument();
        await user.keyboard("{ArrowDown}{Enter}");

        await waitFor(() => expect(testI18n.language).toBe("ja-JP"));
        await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

        expect(document.activeElement).not.toBe(document.body);
        expect(screen.getByRole("tabpanel")).toContainElement(
          document.activeElement as HTMLElement,
        );
        expect(selectButton).toHaveFocus();
        expect(document.getElementById("settings-tab-0")).toHaveAttribute("aria-selected", "true");
      } finally {
        await act(async () => {
          await testI18n.changeLanguage("en-US");
        });
      }
    });
  });
});
