import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PictureRowContent from "./PictureRowContent";

describe("PictureRowContent", () => {
  const props = {
    picture: <img alt="" data-testid="picture" />,
    title: "A title",
    captionStart: "13 / 200",
    captionEnd: "12/24",
  };

  it("shows the picture, the title and both captions", () => {
    render(<PictureRowContent {...props} share={null} />);
    expect(screen.getByTestId("picture")).toBeInTheDocument();
    expect(screen.getByText("A title")).toBeInTheDocument();
    expect(screen.getByText("13 / 200")).toBeInTheDocument();
    expect(screen.getByText("12/24")).toBeInTheDocument();
  });

  it("gives the picture the size of a cover, or the one asked for", () => {
    const box = () => screen.getByTestId("picture").parentElement;
    const { rerender } = render(<PictureRowContent {...props} share={null} />);
    expect(box()).toHaveStyle({ width: "34px", height: "48px" });

    rerender(<PictureRowContent {...props} share={null} pictureSize={{ width: 60, height: 84 }} />);
    expect(box()).toHaveStyle({ width: "60px", height: "84px" });
  });

  // With the caption's own 1.66, a title of two lines and the bar fill the row to the last pixel.
  it("sets the captions tighter than the theme does", () => {
    render(<PictureRowContent {...props} share={null} />);
    expect(screen.getByText("13 / 200")).toHaveStyle({ lineHeight: "1.4" });
    expect(screen.getByText("12/24")).toHaveStyle({ lineHeight: "1.4" });
  });

  it("shows the share as a bar that only the eye sees", () => {
    render(<PictureRowContent {...props} share={0.42} />);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { hidden: true })).toHaveAttribute(
      "aria-valuenow",
      "42",
    );
  });

  it("shows no bar without a share", () => {
    render(<PictureRowContent {...props} share={null} />);
    expect(screen.queryByRole("progressbar", { hidden: true })).not.toBeInTheDocument();
  });
});
