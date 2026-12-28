import { describe, expect, it } from "vitest";
import { isCfiOnScreen, jumpTarget } from "./novelPosition";

const TEXT = "epubcfi(/6/4!/4,/10/1:0,/14/1:20)";
const PARAGRAPH = "epubcfi(/6/4!/4,/10,/14/1:20)";
const PICTURE = "epubcfi(/6/4!/4/8,,/2)";
const PICTURE_THEN_TEXT = "epubcfi(/6/4!/4,/8/2,/12/1:4)";

describe("isCfiOnScreen", () => {
  it.each([
    ["the screen it was made on", TEXT, TEXT, true],
    ["a shorter screen from the same start", TEXT, "epubcfi(/6/4!/4,/10/1:0,/12/1:5)", true],
    ["a longer screen around its start", TEXT, "epubcfi(/6/4!/4,/6/1:3,/20/1:9)", true],
    ["the screen before", TEXT, "epubcfi(/6/4!/4,/4/1:0,/10/1:0)", false],
    ["the second half of its old screen", TEXT, "epubcfi(/6/4!/4,/12/1:5,/18/1:0)", false],
    ["the screen after", TEXT, "epubcfi(/6/4!/4,/14/1:20,/18/1:0)", false],
    ["another section", TEXT, "epubcfi(/6/6!/4,/10/1:0,/14/1:20)", false],
    [
      "a paragraph that now goes on to the next screen",
      PARAGRAPH,
      "epubcfi(/6/4!/4/10,/1:0,/1:90)",
      true,
    ],
    ["the next screen of that paragraph", PARAGRAPH, "epubcfi(/6/4!/4,/10/1:90,/12/1:7)", false],
    [
      "a screen that starts at a later element of that paragraph",
      PARAGRAPH,
      "epubcfi(/6/4!/4,/10/4,/12/1:7)",
      false,
    ],
    [
      "a wrapped chapter that is now longer than the screen",
      "epubcfi(/6/8!/4/2,,/6/1:260)",
      "epubcfi(/6/8!/4/2,/2/1:0,/6/1:160)",
      true,
    ],
    [
      "a paragraph with an id",
      "epubcfi(/6/4!/4,/10[p3],/14/1:20)",
      "epubcfi(/6/4!/4/10[p3],/1:0,/1:90)",
      true,
    ],
    ["a picture at the end of a screen", PICTURE_THEN_TEXT, "epubcfi(/6/4!/4,/4/1:9,/8/2)", true],
    ["the screen after that picture", PICTURE_THEN_TEXT, "epubcfi(/6/4!/4,/10,/14/1:4)", false],
    ["a picture alone", PICTURE, PICTURE, true],
    ["a point, on a range that starts there", "epubcfi(/6/4!/4/8)", PICTURE, true],
    ["a range, on the point it starts at", PICTURE, "epubcfi(/6/4!/4/8)", true],
  ])("%s", (_name, cfi, screen, expected) => {
    expect(isCfiOnScreen(cfi, screen)).toBe(expected);
  });
});

describe("jumpTarget", () => {
  it.each([
    ["a picture alone on its screen", "epubcfi(/6/4!/4/42,,/2)", "epubcfi(/6/4!/4/42)"],
    [
      "a picture in an element with an id",
      "epubcfi(/6/4!/4/42[f1],,/2)",
      "epubcfi(/6/4!/4/42[f1])",
    ],
  ])("gives the start of %s", (_name, cfi, target) => {
    expect(jumpTarget(cfi)).toBe(target);
  });

  // A point in text can bring foliate-js to the character before it, on the screen before.
  it.each([
    ["a range of text", TEXT],
    ["a range from an element to text", PARAGRAPH],
    ["a range from an element to text inside it", "epubcfi(/6/4!/4/2,,/6/1:9)"],
    ["a range with a whole element", "epubcfi(/6/4!/4,/42,/44)"],
    ["a range from text to a picture", "epubcfi(/6/4!/4,/4/1:9,/8/2)"],
    ["a point", "epubcfi(/6/4!/4/2)"],
  ])("keeps %s", (_name, cfi) => {
    expect(jumpTarget(cfi)).toBe(cfi);
  });
});
