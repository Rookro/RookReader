import { getCurrentWindow } from "@tauri-apps/api/window";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockSettingsCommands, renderWithProviders } from "../../../test/utils";
import SettingsView from "./SettingsView";

describe("SettingsView", () => {
  const user = userEvent.setup();
  let onFocus: ((e: { payload: boolean }) => void) | undefined;
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockSettingsCommands();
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

  it("should render all tabs", () => {
    renderWithProviders(<SettingsView />);

    expect(screen.getByRole("tab", { name: /General/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Bookshelf/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /File Navigator/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Reader/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Rendering/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Developer/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /About/i })).toBeInTheDocument();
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

  it("focuses the selected tab when it opens", () => {
    renderWithProviders(<SettingsView />);
    expect(screen.getByRole("tab", { name: /General/i })).toHaveFocus();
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

  it("focuses the selected tab when the window is focused with nothing focused", async () => {
    renderWithProviders(<SettingsView />);
    await user.click(screen.getByRole("tab", { name: /Bookshelf/i }));
    await waitFor(() => expect(onFocus).toBeDefined());
    (document.activeElement as HTMLElement).blur();
    act(() => onFocus?.({ payload: true }));
    expect(screen.getByRole("tab", { name: /Bookshelf/i })).toHaveFocus();
    expect(screen.getByRole("tab", { name: /Bookshelf/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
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
});
