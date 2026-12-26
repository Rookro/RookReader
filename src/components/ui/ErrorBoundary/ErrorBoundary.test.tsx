import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockLog } from "../../../test/mocks/tauri";
import ErrorBoundary from "./ErrorBoundary";

/** What the child throws; null while it renders. */
let broken: { thrown: unknown } | null = null;

const Broken = () => {
  if (broken) {
    throw broken.thrown;
  }
  return <p>content</p>;
};

const renderBoundary = (resetKey = "a") => {
  const ui = (key: string) => (
    <>
      <p>sibling</p>
      <ErrorBoundary
        name="page area"
        resetKey={key}
        fallback={(retry) => (
          <button type="button" onClick={retry}>
            retry
          </button>
        )}
      >
        <Broken />
      </ErrorBoundary>
    </>
  );
  const { rerender } = render(ui(resetKey));
  return { changeKey: (key: string) => rerender(ui(key)) };
};

const fallback = () => screen.queryByRole("button", { name: "retry" });
const content = () => screen.queryByText("content");

describe("ErrorBoundary", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    broken = { thrown: new Error("boom") };
    // React reports each caught error on the console too.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => consoleError.mockRestore();
  });

  it("shows the fallback in place of children that throw, and leaves its siblings", () => {
    renderBoundary();

    expect(fallback()).toBeInTheDocument();
    expect(content()).not.toBeInTheDocument();
    expect(screen.getByText("sibling")).toBeInTheDocument();
  });

  it("logs the name, the error, its stack and the component stack", () => {
    renderBoundary();

    expect(mockLog.error).toHaveBeenCalledOnce();
    const logged = String(vi.mocked(mockLog.error).mock.calls[0]?.at(0));
    expect(logged).toContain("page area");
    expect(logged).toContain("Error: boom");
    expect(logged).toContain("ErrorBoundary.test.tsx");
    expect(logged).toMatch(/at ErrorBoundary/);
  });

  it.each([
    ["a string", "boom"],
    ["null", null],
  ])("catches a thrown %s", (_, thrown) => {
    broken = { thrown };

    renderBoundary();

    expect(fallback()).toBeInTheDocument();
    expect(mockLog.error).toHaveBeenCalledWith(expect.stringContaining(`: ${thrown}\n`));
  });

  it("renders the children anew on retry", async () => {
    renderBoundary();
    broken = null;

    await user.click(screen.getByRole("button", { name: "retry" }));

    expect(content()).toBeInTheDocument();
    expect(fallback()).not.toBeInTheDocument();
  });

  it("keeps the fallback when a retry fails again", async () => {
    renderBoundary();

    await user.click(screen.getByRole("button", { name: "retry" }));

    expect(fallback()).toBeInTheDocument();
    expect(mockLog.error).toHaveBeenCalledTimes(2);
  });

  it("renders the children anew when the reset key changes", () => {
    const { changeKey } = renderBoundary("a");
    broken = null;

    changeKey("b");

    expect(content()).toBeInTheDocument();
  });

  it("keeps the fallback when the children fail again after the reset key changed", () => {
    const { changeKey } = renderBoundary("a");

    changeKey("b");

    expect(fallback()).toBeInTheDocument();
    expect(mockLog.error).toHaveBeenCalledTimes(2);
  });

  it("keeps the fallback while the reset key stays the same", () => {
    const { changeKey } = renderBoundary("a");
    broken = null;

    changeKey("a");

    expect(fallback()).toBeInTheDocument();
  });
});
