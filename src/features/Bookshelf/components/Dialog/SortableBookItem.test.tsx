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
  const sortable = (isDragging: boolean) =>
    ({
      attributes: {
        role: "button",
        tabIndex: 0,
        "aria-roledescription": "sortable",
      },
      listeners: {
        onKeyDown: vi.fn(),
      },
      setNodeRef: vi.fn(),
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

  it("has one focusable, labelled drag handle", () => {
    vi.mocked(useSortable).mockReturnValue(sortable(false));
    const book = createMockBookWithState({ displayName: "Vol 1" });
    renderWithProviders(<SortableBookItem book={book} index={0} />);

    expect(screen.getAllByRole("button")).toHaveLength(1);
    const handle = screen.getByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.drag-handle", { name: book.displayName }),
    });
    expect(handle).toHaveAttribute("tabindex", "0");
    expect(handle).toHaveAttribute("aria-roledescription", "sortable");
    expect(handle.querySelector("button, [tabindex]")).toBeNull();
  });
});
