import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import dummy_thumbnail from "../../assets/dummy_thumbnail.svg";
import CoverImage from "./CoverImage";

describe("CoverImage", () => {
  it("shows the cover from its path", () => {
    render(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", "asset://a.jpg");
  });

  it("cannot be dragged, so that a press that moves a little is still a click", () => {
    render(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("draggable", "false");
  });

  it.each([null, ""])("shows the placeholder when the path is %j", (thumbnailPath) => {
    render(<CoverImage thumbnailPath={thumbnailPath} alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", dummy_thumbnail);
  });

  it("shows the placeholder once the cover fails, and keeps it for the same path", () => {
    const { rerender } = render(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    fireEvent.error(screen.getByAltText("Cover"));
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", dummy_thumbnail);
    rerender(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", dummy_thumbnail);
  });

  it("loads a new path at once after a failure", () => {
    const { rerender } = render(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    fireEvent.error(screen.getByAltText("Cover"));
    rerender(<CoverImage thumbnailPath="b.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", "asset://b.jpg");
  });

  it("records nothing when the placeholder fails", () => {
    const { rerender } = render(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    fireEvent.error(screen.getByAltText("Cover"));
    // The placeholder fails too; the failure of "a.jpg" must survive it.
    fireEvent.error(screen.getByAltText("Cover"));
    rerender(<CoverImage thumbnailPath={null} alt="Cover" />);
    fireEvent.error(screen.getByAltText("Cover"));
    rerender(<CoverImage thumbnailPath="a.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", dummy_thumbnail);
    // Nor does it stop the next real path from loading.
    rerender(<CoverImage thumbnailPath="b.jpg" alt="Cover" />);
    expect(screen.getByAltText("Cover")).toHaveAttribute("src", "asset://b.jpg");
  });
});
