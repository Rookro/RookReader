import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import Tooltip from "../../../components/ui/Tooltip";
import { useTooltipShown, useViewShown, ViewShownContext } from "../../../hooks/useViewShown";
import { renderWithProviders } from "../../../test/utils";
import SidePanels from "./SidePanels";

function VisibilityProbe() {
  return (
    <>
      <Tooltip title="Panel tip">
        <button type="button">Action</button>
      </Tooltip>
      <div data-testid="view-shown">{String(useViewShown())}</div>
      <div data-testid="tooltip-shown">{String(useTooltipShown())}</div>
    </>
  );
}

const fragile = { isBroken: false };

function Fragile() {
  if (fragile.isBroken) {
    throw new Error("boom");
  }
  return <p>Recovered</p>;
}

describe("SidePanels", () => {
  const user = userEvent.setup();
  const mockTabs = [
    {
      id: 0,
      label: "Tab 1",
      icon: <span />,
      panel: <div data-testid="panel-1">Panel 1 Content</div>,
    },
    {
      id: 1,
      label: "Tab 2",
      icon: <span />,
      panel: <div data-testid="panel-2">Panel 2 Content</div>,
    },
  ];

  it("should render active panel correctly", () => {
    // Show first panel
    renderWithProviders(<SidePanels tabs={mockTabs} index={0} isHidden={false} />);
    expect(screen.getByTestId("panel-1")).toBeInTheDocument();
    expect(screen.queryByTestId("panel-2")).not.toBeInTheDocument();

    // Show second panel
    renderWithProviders(<SidePanels tabs={mockTabs} index={1} isHidden={false} />);
    expect(screen.getByTestId("panel-2")).toBeInTheDocument();
  });

  it("keeps the open panel when a language change renames its tab", () => {
    const { rerender } = renderWithProviders(
      <SidePanels tabs={mockTabs} index={0} isHidden={false} />,
    );
    const panel = screen.getByTestId("panel-1");

    const renamedTabs = mockTabs.map((tab) => ({ ...tab, label: `Renamed ${tab.id}` }));
    rerender(<SidePanels tabs={renamedTabs} index={0} isHidden={false} />);

    expect(screen.getByTestId("panel-1")).toBe(panel);
  });

  it("marks its container as the side pane, inert while the pane is hidden", () => {
    const { container, rerender } = renderWithProviders(
      <SidePanels tabs={mockTabs} index={0} isHidden={true} />,
    );
    const panels = container.firstElementChild;
    expect(panels).toHaveAttribute("data-side-pane");
    expect(panels).toHaveAttribute("inert");

    rerender(<SidePanels tabs={mockTabs} index={0} isHidden={false} />);
    expect(panels).not.toHaveAttribute("inert");
  });

  it("replaces only the panel that cannot be rendered, and tries it again when its tab is reopened", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => consoleError.mockRestore());
    fragile.isBroken = true;
    const tabs = [{ ...mockTabs[0], panel: <Fragile /> }, mockTabs[1]];
    const message = "This panel could not be shown.";
    const { rerender } = renderWithProviders(<SidePanels tabs={tabs} index={0} isHidden={false} />);
    expect(screen.getByText(message)).toBeInTheDocument();

    rerender(<SidePanels tabs={tabs} index={1} isHidden={false} />);
    expect(screen.getByTestId("panel-2")).toBeInTheDocument();
    expect(screen.queryByText(message)).not.toBeInTheDocument();

    fragile.isBroken = false;
    rerender(<SidePanels tabs={tabs} index={0} isHidden={false} />);
    expect(screen.getByText("Recovered")).toBeInTheDocument();
  });

  it("hides tooltips when the side pane hides without marking the view hidden for layout hooks", async () => {
    const probeTabs = [{ id: 0, label: "Tab 1", icon: <span />, panel: <VisibilityProbe /> }];
    const { rerender } = renderWithProviders(
      <ViewShownContext value={true}>
        <SidePanels tabs={probeTabs} index={0} isHidden={false} />
      </ViewShownContext>,
    );

    await user.hover(screen.getByRole("button", { name: "Panel tip" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Panel tip");
    expect(screen.getByTestId("view-shown")).toHaveTextContent("true");
    expect(screen.getByTestId("tooltip-shown")).toHaveTextContent("true");

    rerender(
      <ViewShownContext value={true}>
        <SidePanels tabs={probeTabs} index={0} isHidden={true} />
      </ViewShownContext>,
    );
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    expect(screen.getByTestId("tooltip-shown")).toHaveTextContent("false");
    expect(screen.getByTestId("view-shown")).toHaveTextContent("true");

    rerender(
      <ViewShownContext value={false}>
        <SidePanels tabs={probeTabs} index={0} isHidden={false} />
      </ViewShownContext>,
    );
    expect(screen.getByTestId("tooltip-shown")).toHaveTextContent("false");
  });
});
