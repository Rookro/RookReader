import { describe, expect, it } from "vitest";
import { REVERT_ON_LEAVE_ATTR, revertPathInputOnLeave } from "./revertOnLeave";

describe("revertPathInputOnLeave", () => {
  it("resets inputs carrying REVERT_ON_LEAVE_ATTR to defaultValue and leaves others alone", () => {
    const marked = document.createElement("input");
    marked.defaultValue = "/current/path";
    marked.value = "/half/typed";
    marked.setAttribute(REVERT_ON_LEAVE_ATTR, "");

    const plain = document.createElement("input");
    plain.defaultValue = "/original";
    plain.value = "/edited";

    revertPathInputOnLeave(marked);
    revertPathInputOnLeave(plain);
    revertPathInputOnLeave(document.createElement("div"));
    revertPathInputOnLeave(null);

    expect(marked.value).toBe("/current/path");
    expect(plain.value).toBe("/edited");
  });
});
