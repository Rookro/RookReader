import { describe, expect, it } from "vitest";
import { parsePageNumber } from "./pageNumber";

describe("parsePageNumber", () => {
  it.each([
    ["12", 12],
    [" 12 ", 12],
    ["１２", 12],
    ["　１２", 12],
    ["0", 1],
    ["188", 188],
    ["999", 188],
    ["99999999999999999999", 188],
  ])("reads %j as page %i of 188", (input, page) => {
    expect(parsePageNumber(input, 188)).toBe(page);
  });

  it.each(["", " ", "-5", "1.5", "1e2", "abc", "1 2"])("takes %j for no number", (input) => {
    expect(parsePageNumber(input, 188)).toBeNull();
  });
});
