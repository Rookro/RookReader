import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import SelectionMark from "./SelectionMark";

/** Renders the mark of book 1 while the books `ids` are selected. */
const renderMark = (ids: number[], onClick = vi.fn()) => {
  const utils = renderWithProviders(<SelectionMark bookId={1} onClick={onClick} />, {
    preloadedState: {
      bookshelfSelection: {
        selectedIds: Object.fromEntries(ids.map((id) => [id, true as const])),
        selectedCount: ids.length,
        anchorBookId: ids[0] ?? null,
        shiftRun: null,
      },
    },
  });
  return { ...utils, onClick, mark: screen.getByTestId("selection-mark") };
};

describe("SelectionMark", () => {
  it("is an empty box, hidden until the card is pointed at, while nothing is selected", () => {
    const { mark } = renderMark([]);
    expect(screen.queryByTestId("CheckIcon")).toBeNull();
    expect(mark).toHaveStyle({ opacity: "0" });
    const cssText = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    expect(cssText).toMatch(/\.MuiCard-root:hover \S+\s*\{[^}]*opacity:\s*1/);
  });

  it("is a visible empty box while another book is selected", () => {
    const { mark } = renderMark([2]);
    expect(screen.queryByTestId("CheckIcon")).toBeNull();
    expect(mark).toHaveStyle({ opacity: "1" });
  });

  it("is checked and visible while its book is selected", () => {
    const { mark } = renderMark([1, 2]);
    expect(screen.getByTestId("CheckIcon")).toBeInTheDocument();
    expect(mark).toHaveStyle({ opacity: "1" });
  });

  it("reports a click, and is no button and no Tab stop", () => {
    const { mark, onClick, container } = renderMark([]);
    fireEvent.click(mark);
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("[tabindex]")).toBeNull();
  });
});
