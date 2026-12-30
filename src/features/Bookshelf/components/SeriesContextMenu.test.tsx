import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Series } from "../../../domain/entities";
import { createMockBookshelfActions } from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import SeriesContextMenu, { type SeriesContextMenuProps } from "./SeriesContextMenu";

describe("SeriesContextMenu", () => {
  const user = userEvent.setup();
  const mockSeries: Series = { id: 1, name: "Test Series", createdAt: "2026-03-01T15:30:00Z" };

  const mockActions = createMockBookshelfActions();

  const defaultProps: SeriesContextMenuProps = {
    series: mockSeries,
    anchor: { mouseX: 100, mouseY: 100 },
    origin: { kind: "pointer" },
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onUngroupRequested: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderSeriesContextMenu = (props = defaultProps) => {
    return renderWithProviders(
      <BookshelfActionsContext.Provider value={mockActions}>
        <SeriesContextMenu {...props} />
      </BookshelfActionsContext.Provider>,
    );
  };

  it("should render menu items when anchor is provided", () => {
    renderSeriesContextMenu();

    expect(screen.getByText(/Ungroup Series/i)).toBeInTheDocument();
    expect(screen.getByText(/Edit Series Order/i)).toBeInTheDocument();
  });

  it("should open the edit-order dialog for this series and close when Edit Order is clicked", async () => {
    renderSeriesContextMenu();

    await user.click(screen.getByText(/Edit Series Order/i));

    expect(mockActions.openEditSeriesOrderDialog).toHaveBeenCalledWith(mockSeries.id, {
      kind: "pointer",
    });
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("asks for the ungroup through onUngroupRequested and closes", async () => {
    renderSeriesContextMenu();

    await user.click(screen.getByText(/Ungroup Series/i));

    expect(defaultProps.onUngroupRequested).toHaveBeenCalledTimes(1);
    expect(defaultProps.onClose).toHaveBeenCalled();
    expect(screen.queryByText("Ungroup this series?")).not.toBeInTheDocument();
  });

  it("gives the edit-order dialog its origin", async () => {
    const origin = { kind: "grid", key: "series:1", index: 2 } as const;
    renderSeriesContextMenu({ ...defaultProps, origin });

    await user.click(screen.getByText(/Edit Series Order/i));

    expect(mockActions.openEditSeriesOrderDialog).toHaveBeenCalledWith(mockSeries.id, origin);
  });

  it("offers to open the series first", async () => {
    renderSeriesContextMenu();
    await user.click(screen.getAllByRole("menuitem")[0]);
    expect(defaultProps.onOpen).toHaveBeenCalledOnce();
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("offers Rename Series, which opens its dialog with the origin", async () => {
    const origin = { kind: "grid", key: "series:1", index: 2 } as const;
    renderSeriesContextMenu({ ...defaultProps, origin });
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Open",
      "Rename Series",
      "Edit Series Order",
      "Ungroup series",
    ]);

    await user.click(items[1]);

    expect(mockActions.openRenameSeriesDialog).toHaveBeenCalledWith(mockSeries.id, origin);
    expect(defaultProps.onClose).toHaveBeenCalledWith();
  });

  it("should not render menu when anchor is null", () => {
    renderSeriesContextMenu({ ...defaultProps, anchor: null });
    expect(screen.queryByText(/Ungroup Series/i)).not.toBeInTheDocument();
  });

  it("should prevent default and stop propagation on context menu event", async () => {
    renderSeriesContextMenu();

    const menu = screen.getByRole("menu");
    fireEvent.mouseDown(menu, { button: 2 });
    // Create event manually to spy on it
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
    });
    vi.spyOn(event, "preventDefault");
    vi.spyOn(event, "stopPropagation");

    fireEvent(menu, event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(defaultProps.onClose).toHaveBeenCalled();
  });
});
