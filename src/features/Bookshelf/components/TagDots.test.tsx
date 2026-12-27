import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createMockTag } from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import TagDots, { type CardSize, dotCount } from "./TagDots";

const tags = (count: number) =>
  Array.from({ length: count }, (_, i) => createMockTag({ id: i + 1, name: `Tag${i + 1}` }));

const renderDots = (count: number, size: CardSize = "medium") =>
  renderWithProviders(
    <TagDots tags={tags(count)} size={size} pointed={null} rowRef={() => {}} id="tags" />,
  );

describe("TagDots", () => {
  it.each([
    ["small", 7, 7],
    ["small", 8, 6],
    ["medium", 9, 9],
    ["medium", 10, 8],
    ["large", 11, 11],
    ["large", 12, 10],
  ] as const)("at size %s, %i tags get %i dots", (size, count, dots) => {
    expect(dotCount(count, size)).toBe(dots);
    const { container } = renderDots(count, size);
    const rest = count - dots;
    expect(container.querySelectorAll("[data-tag-index]")).toHaveLength(dots + (rest ? 1 : 0));
    expect(container.textContent).toBe(rest ? `+${rest}` : "");
  });

  it("is an image named after its tags, in their order", () => {
    renderDots(2);
    expect(screen.getByRole("img", { name: "Tags: Tag1, Tag2" })).toHaveAttribute("id", "tags");
  });

  it("without tags keeps its height and is no image", () => {
    const { container } = renderDots(0);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.firstChild).toHaveStyle({ height: "14px" });
  });
});
