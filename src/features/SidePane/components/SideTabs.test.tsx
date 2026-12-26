import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../test/mocks/tauri";
import { createReaderActionSpies, TestReader } from "../../../test/readerInput";
import { mockSettingsCommands, renderWithProviders } from "../../../test/utils";
import { ReaderInputProvider } from "../../BookReader/input/ReaderInputContext";
import SideTabs from "./SideTabs";

describe("SideTabs", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  const mockTabs = [
    { id: 0, label: "Tab 1", icon: <span data-testid="icon-1" />, panel: <div /> },
    { id: 5, label: "Tab 2", icon: <span data-testid="icon-2" />, panel: <div /> },
  ];

  it("should render tabs correctly", () => {
    renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={false} />);
    expect(screen.getByRole("tablist", { name: "Side panel" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tab 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Tab 2")).toBeInTheDocument();
  });

  it("saves the id of a different tab when it is clicked", async () => {
    const { store } = renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={true} />);

    const tab2 = screen.getByLabelText("Tab 2");
    await user.click(tab2);

    expect(store.getState().settings.layout.sidePane.tabIndex).toBe(5);
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  it("should toggle visibility when the same tab is clicked (visible -> hidden)", async () => {
    const { store } = renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={false} />);
    await user.click(screen.getByLabelText("Tab 1"));
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(true);
  });

  it("should toggle visibility when the same tab is clicked (hidden -> visible)", async () => {
    const { store } = renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={true} />);
    await user.click(screen.getByLabelText("Tab 1"));
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  it.each([
    { from: "shown", isHidden: false },
    { from: "hidden", isHidden: true },
  ])("keeps the tab's id when the active tab toggles a $from pane", async ({ isHidden }) => {
    const { store } = renderWithProviders(
      <SideTabs tabs={mockTabs} index={1} isHidden={isHidden} />,
    );

    await user.click(screen.getByLabelText("Tab 2"));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: !isHidden, tabIndex: 5 });
  });

  it("returns the arrow keys to the reader after a tab is clicked", async () => {
    const actions = createReaderActionSpies();
    renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} />
        <SideTabs tabs={mockTabs} index={0} isHidden={false} />
      </ReaderInputProvider>,
    );

    await user.click(screen.getByLabelText("Tab 2"));
    expect(document.activeElement).toBe(document.body);
    await user.keyboard("{ArrowDown}");

    expect(actions.nextPage).toHaveBeenCalled();
  });

  it("marks the tab strip as the side pane", () => {
    renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={false} />);
    expect(screen.getByRole("tablist").closest("[data-side-pane]")).not.toBeNull();
  });

  it("hides the pane and returns focus when the active tab is re-selected with the keyboard", async () => {
    const { store } = renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={false} />);
    screen.getByLabelText("Tab 1").focus();

    await user.keyboard("{Enter}");

    expect(store.getState().settings.layout.sidePane.isHidden).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  it("should move the pane on the click, before the settings round-trip resolves", async () => {
    // A backend that never answers: only the optimistic update can change the store.
    mockTauri.invoke.mockImplementation((command: string) =>
      command === "set_settings" ? new Promise(() => {}) : Promise.resolve(undefined),
    );
    const { store } = renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={true} />);

    await user.click(screen.getByLabelText("Tab 2"));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: false, tabIndex: 5 });
    // The change is still persisted.
    expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
      patch: { layout: { sidePane: { isHidden: false, tabIndex: 5 } } },
    });
  });

  it("should describe each tab with a tooltip", async () => {
    renderWithProviders(<SideTabs tabs={mockTabs} index={0} isHidden={false} />);
    await user.hover(screen.getByLabelText("Tab 1"));

    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tab 1");
  });
});
