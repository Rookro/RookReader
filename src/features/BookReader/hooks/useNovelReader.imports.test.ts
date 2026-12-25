import { expect, it, vi } from "vitest";

const evaluated = vi.hoisted(() => ({ view: false }));
vi.mock("foliate-js/view.js", () => {
  evaluated.view = true;
  return {};
});
vi.mock("foliate-js/paginator.js", () => ({ Paginator: class {} }));
vi.mock("@tauri-apps/plugin-log");

it("imports foliate-js/view.js for the element it defines", async () => {
  await import("./useNovelReader");
  expect(evaluated.view).toBe(true);
});
