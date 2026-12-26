import { error } from "@tauri-apps/plugin-log";
import { openUrl } from "@tauri-apps/plugin-opener";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isOpenableUrl, openExternalUrl } from "./externalUrl";

describe("externalUrl", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["https://a.example/?v=1", true],
    ["HTTP://a.example", true],
    ["mailto:a@example.com?subject=x", true],
    ["javascript:alert(1)", false],
    ["file:///C:/a.exe", false],
    ["data:text/html,x", false],
    ["tel:1", false],
    ["ch1.xhtml", false],
    ["", false],
    [null, false],
    [undefined, false],
  ])("isOpenableUrl(%s) is %s", (href, expected) => {
    expect(isOpenableUrl(href)).toBe(expected);
  });

  it("opens the address and logs a failure", async () => {
    vi.mocked(openUrl).mockRejectedValueOnce(new Error("no browser"));

    openExternalUrl("https://a.example/?v=1");

    expect(openUrl).toHaveBeenCalledExactlyOnceWith("https://a.example/?v=1");
    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith(expect.stringContaining("no browser")),
    );
  });
});
