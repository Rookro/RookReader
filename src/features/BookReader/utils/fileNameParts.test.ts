import { describe, expect, it } from "vitest";
import { fileNameParts } from "./fileNameParts";

describe("fileNameParts", () => {
  it.each([
    ["001.jpg", "", "001.jpg"],
    ["1.png", "", "1.png"],
    ["星をめぐる旅_第12巻_005.jpg", "星をめぐる旅_第12巻_", "005.jpg"],
    ["ab😀12.jpg", "ab", "😀12.jpg"],
    ["", "", ""],
  ])("splits %s", (name, head, tail) => {
    expect(fileNameParts(name)).toEqual({ head, tail });
  });
});
