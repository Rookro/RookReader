import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createMockBookWithState } from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import BookRowContent from "./BookRowContent";

describe("BookRowContent", () => {
  const bar = () => screen.queryByRole("progressbar", { hidden: true });

  it("shows the cover, the title, the position and the given text", () => {
    const book = createMockBookWithState({
      displayName: "Vol 1.zip",
      thumbnailPath: "cover.jpg",
      lastReadPageIndex: 12,
      totalPages: 200,
    });
    const { container } = renderWithProviders(<BookRowContent book={book} captionEnd="12/24" />);
    expect(container.querySelector("img")).toHaveAttribute("src", "asset://cover.jpg");
    expect(screen.getByText("Vol 1.zip")).toBeInTheDocument();
    expect(screen.getByText("13 / 200")).toBeInTheDocument();
    expect(screen.getByText("12/24")).toBeInTheDocument();
    expect(bar()).toHaveAttribute("aria-valuenow", "6.5");
  });

  it("shows a novel's position as a percentage", () => {
    renderWithProviders(
      <BookRowContent book={createMockBookWithState({ progress: 0.426, totalPages: 0 })} />,
    );
    expect(screen.getByText("42%")).toBeInTheDocument();
  });

  it("shows neither text nor bar without a position", () => {
    renderWithProviders(
      <BookRowContent
        book={createMockBookWithState({ displayName: "Vol 1.zip", lastReadPageIndex: null })}
      />,
    );
    expect(bar()).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+ \/ \d+|%/)).not.toBeInTheDocument();
  });
});
