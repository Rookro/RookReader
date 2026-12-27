import { describe, expect, it } from "vitest";
import { isNameTaken } from "./names";

describe("isNameTaken", () => {
  const items = [
    { id: 1, name: "SF" },
    { id: 2, name: " Manga " },
  ];

  it.each([
    ["the same name", "SF", undefined, true],
    ["a name with spaces around it, full-width ones too", "  SF　", undefined, true],
    ["a name an item has with spaces around it", "Manga", undefined, true],
    ["another case", "sf", undefined, false],
    ["full-width letters", "ＳＦ", undefined, false],
    ["a longer name", "SF 2", undefined, false],
    ["no name", "", undefined, false],
    ["the edited item's own name", "SF", 1, false],
    ["another item's name while editing", "SF", 2, true],
  ])("%s", (_case, name, editedId, expected) => {
    expect(isNameTaken(name, items, editedId)).toBe(expected);
  });
});
