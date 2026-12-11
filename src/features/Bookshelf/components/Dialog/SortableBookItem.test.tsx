import { useSortable } from "@dnd-kit/sortable";
import { createTheme } from "@mui/material";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { createMockBookWithState } from "../../../../test/factories";
import { renderWithProviders } from "../../../../test/utils";
import SortableBookItem from "./SortableBookItem";

vi.mock("@dnd-kit/sortable", () => ({ useSortable: vi.fn() }));

describe("SortableBookItem", () => {
  const sortable = (isDragging: boolean, roleDescription = "sortable book") =>
    ({
      attributes: {
        role: "button",
        tabIndex: 0,
        "aria-roledescription": roleDescription,
      },
      listeners: {
        onKeyDown: vi.fn(),
      },
      setNodeRef: vi.fn(),
      setActivatorNodeRef: vi.fn(),
      transform: null,
      transition: undefined,
      isDragging,
    }) as unknown as ReturnType<typeof useSortable>;

  // A theme token in an inline style is not a colour, so the highlight never showed
  it("highlights the volume being dragged", () => {
    vi.mocked(useSortable).mockReturnValue(sortable(true));
    renderWithProviders(
      <SortableBookItem book={createMockBookWithState({ displayName: "Vol 1" })} index={0} />,
    );

    expect(screen.getByRole("listitem")).toHaveStyle({
      backgroundColor: createTheme().palette.action.hover,
    });
  });

  it("has one focusable, labelled drag handle with a localized role description", () => {
    expect(
      i18n.exists("bookshelf.series.edit-order.role-description", {
        lng: "en-US",
        fallbackLng: false,
      }),
    ).toBe(true);
    expect(
      i18n.exists("bookshelf.series.edit-order.role-description", {
        lng: "ja-JP",
        fallbackLng: false,
      }),
    ).toBe(true);

    const roleDescription = i18n.t("bookshelf.series.edit-order.role-description");
    const mockSortable = sortable(false, roleDescription);
    vi.mocked(useSortable).mockReturnValue(mockSortable);
    const book = createMockBookWithState({ id: 7, displayName: "Vol 1" });
    renderWithProviders(<SortableBookItem book={book} index={0} />);

    expect(useSortable).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        attributes: { roleDescription },
      }),
    );

    expect(screen.getAllByRole("button")).toHaveLength(1);
    const handle = screen.getByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: book.displayName }),
    });
    expect(handle).toHaveAttribute("tabindex", "0");
    expect(handle).toHaveAttribute("aria-roledescription", roleDescription);
    expect(handle.querySelector("button, [tabindex]")).toBeNull();
    expect(mockSortable.setActivatorNodeRef).toHaveBeenCalledWith(handle);
  });
});
