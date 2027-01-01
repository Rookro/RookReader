import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import { PageCell, type PageCellProps } from "./PageCell";

vi.mock("../PagePicture", () => ({
  default: ({ index }: { index: number }) => <div data-testid="picture">{index}</div>,
}));

const LONG = "星をめぐる旅と午後の探偵たち_第12巻_005.jpg";

const renderCell = (props: Partial<PageCellProps> = {}) => {
  const onClick = vi.fn();
  renderWithProviders(
    <PageCell
      index={4}
      name="005.jpg"
      selected={false}
      id="cell-4"
      keyboardActive={false}
      onClick={onClick}
      {...props}
    />,
  );
  return { onClick, cell: screen.getByRole("option") };
};

describe("PageCell", () => {
  const user = userEvent.setup();

  it("shows the picture, the number and the file name", () => {
    const { cell } = renderCell();

    expect(screen.getByTestId("picture")).toHaveTextContent("4");
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("005.jpg")).toBeInTheDocument();
    expect(cell).toHaveAccessibleName("Page 5, 005.jpg");
    expect(cell).toHaveAttribute("id", "cell-4");
    expect(cell).toHaveAttribute("tabindex", "-1");
  });

  it("keeps the end of a long name and gives the whole one in the tooltip", async () => {
    const { cell } = renderCell({ name: LONG });

    expect(screen.getByText("005.jpg")).toHaveStyle({ flexShrink: "0" });
    expect(screen.getByText("星をめぐる旅と午後の探偵たち_第12巻_")).toHaveStyle({
      textOverflow: "ellipsis",
    });
    await user.hover(cell);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(LONG);
  });

  it("shows the tooltip of the keyboard's active cell", () => {
    const { cell } = renderCell({ keyboardActive: true });

    expect(screen.getByRole("tooltip")).toHaveTextContent("005.jpg");
    expect(cell).toHaveClass("Mui-focusVisible");
  });

  it("shows only the number of a page without a name", async () => {
    const { cell } = renderCell({ name: null, keyboardActive: true });

    expect(cell).toHaveAccessibleName("Page 5");
    expect(cell).toHaveTextContent(/^45$/);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("marks a page that is on screen with a line and a bold number", () => {
    const { cell } = renderCell({ selected: true });

    expect(cell).toHaveAttribute("aria-selected", "true");
    expect(cell).toHaveClass("Mui-selected");
    expect(cell).toHaveStyle({ outlineOffset: "-2px" });
    expect(screen.getByText("5")).toHaveStyle({ fontWeight: "700" });
  });

  it("reports a click with the page and leaves the focus alone", async () => {
    const { cell, onClick } = renderCell();

    await user.click(cell);

    expect(onClick).toHaveBeenCalledWith(4);
    expect(document.body).toHaveFocus();
  });
});
