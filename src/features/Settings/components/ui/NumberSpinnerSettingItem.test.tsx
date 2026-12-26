import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import NumberSpinnerSettingItem from "./NumberSpinnerSettingItem";

/** An item whose stored value changes only when the test finishes each save. */
function SlowStore({
  saves,
  committed,
}: {
  saves: Array<() => void>;
  committed: Array<number | null>;
}) {
  const [stored, setStored] = useState(100);
  return (
    <NumberSpinnerSettingItem
      primaryText="Test Title"
      value={stored}
      onValueCommitted={(value) => {
        committed.push(value);
        return new Promise<void>((resolve) => {
          saves.push(() => {
            setStored(value ?? 16);
            resolve();
          });
        });
      }}
    />
  );
}

describe("NumberSpinnerSettingItem", () => {
  it("should render correctly with given texts", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        secondaryText="Test Description"
        value={10}
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByText("Test Title")).toBeInTheDocument();
    expect(screen.getByText("Test Description")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("10");
  });

  it("should render icon if provided", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        icon={<div data-testid="test-icon" />}
        value={10}
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByTestId("test-icon")).toBeInTheDocument();
  });

  it("should render unit if provided", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={10}
        unit="px"
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByText("px")).toBeInTheDocument();
  });

  it("should display helper text when error is true", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={10}
        error={true}
        helperText="Error message"
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByText("Error message")).toBeInTheDocument();
  });

  it("disables the increment button at max", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={65535}
        min={0}
        max={65535}
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Increase")).toBeDisabled();
    expect(screen.getByLabelText("Decrease")).not.toBeDisabled();
  });

  it("disables the decrement button at min", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={0}
        min={0}
        max={65535}
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Decrease")).toBeDisabled();
    expect(screen.getByLabelText("Increase")).not.toBeDisabled();
  });

  it("forwards allowOutOfRange: a typed value beyond max reaches onValueCommitted unclamped", async () => {
    const user = userEvent.setup();
    const onValueCommitted = vi.fn();
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={100}
        min={0}
        max={200}
        onValueCommitted={onValueCommitted}
      />,
    );

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "500");
    await user.tab(); // Blur commits the value.

    // Without allowOutOfRange the value would be clamped to 200; here it passes through so
    // the backend can validate and surface an inline message.
    expect(onValueCommitted.mock.calls.at(-1)?.[0]).toBe(500);
  });

  it("shows the stored value again when the field is cleared and the value does not change", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <NumberSpinnerSettingItem primaryText="Test Title" value={10} onValueCommitted={vi.fn()} />,
    );

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.tab();

    expect(input).toHaveValue("10");
  });

  it("follows a stored value changed elsewhere", () => {
    const element = (value: number) => (
      <NumberSpinnerSettingItem primaryText="Test Title" value={value} onValueCommitted={vi.fn()} />
    );
    const { rerender } = renderWithProviders(element(10));

    rerender(element(20));

    expect(screen.getByRole("textbox")).toHaveValue("20");
  });

  it("keeps a typed value that was not saved, for its inline error", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={100}
        max={200}
        onValueCommitted={vi.fn()}
      />,
    );

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "500");
    await user.tab();

    expect(input).toHaveValue("500");
  });

  it("keeps stepping from its own value while earlier saves are still on their way", async () => {
    const user = userEvent.setup();
    const saves: Array<() => void> = [];
    const committed: Array<number | null> = [];
    renderWithProviders(<SlowStore saves={saves} committed={committed} />);
    const input = screen.getByRole("textbox");
    await user.click(input);

    await user.keyboard("{ArrowUp}{ArrowUp}");
    await act(async () => saves.shift()?.());
    expect(input).toHaveValue("102");

    await user.keyboard("{ArrowUp}");
    await act(async () => {
      while (saves.length > 0) saves.shift()?.();
    });
    expect(committed).toEqual([101, 102, 103]);
    expect(input).toHaveValue("103");
  });

  it("is a plain text field named by its title and described by its description", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        secondaryText="Test Description"
        value={10}
        onValueCommitted={vi.fn()}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Test Title" });
    expect(field).toHaveAccessibleDescription("Test Description");
    expect(field).toBeValid();
    expect(field).not.toHaveAttribute("aria-roledescription");
  });

  it("ties the error message to the field", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        secondaryText="Test Description"
        value={10}
        error
        helperText="Out of range"
        onValueCommitted={vi.fn()}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Test Title" });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription("Test Description Out of range");
  });

  it("refers to no description when it has none", () => {
    renderWithProviders(
      <NumberSpinnerSettingItem
        primaryText="Test Title"
        value={10}
        helperText=""
        onValueCommitted={vi.fn()}
      />,
    );

    expect(screen.getByRole("textbox")).not.toHaveAttribute("aria-describedby");
  });
});
