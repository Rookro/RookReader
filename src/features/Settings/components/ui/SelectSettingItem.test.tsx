import { MenuItem } from "@mui/material";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import SelectSettingItem from "./SelectSettingItem";

describe("SelectSettingItem", () => {
  it("should render correctly with given texts", () => {
    renderWithProviders(
      <SelectSettingItem
        primaryText="Test Title"
        secondaryText="Test Description"
        onChange={vi.fn()}
      >
        <MenuItem value="1">Option 1</MenuItem>
        <MenuItem value="2">Option 2</MenuItem>
      </SelectSettingItem>,
    );

    expect(screen.getByText("Test Title")).toBeInTheDocument();
    expect(screen.getByText("Test Description")).toBeInTheDocument();
  });

  it("should render icon if provided", () => {
    renderWithProviders(
      <SelectSettingItem
        primaryText="Test Title"
        icon={<div data-testid="test-icon" />}
        onChange={vi.fn()}
      >
        <MenuItem value="1">Option 1</MenuItem>
      </SelectSettingItem>,
    );

    expect(screen.getByTestId("test-icon")).toBeInTheDocument();
  });

  it("is named by its title and described by its description", () => {
    renderWithProviders(
      <SelectSettingItem
        primaryText="Test Title"
        secondaryText="Test Description"
        value="1"
        onChange={vi.fn()}
      >
        <MenuItem value="1">Option 1</MenuItem>
      </SelectSettingItem>,
    );

    const select = screen.getByRole("combobox", { name: "Test Title" });
    expect(select).toHaveAccessibleDescription("Test Description");
  });

  it("refers to no description when it has none", () => {
    renderWithProviders(
      <SelectSettingItem primaryText="Test Title" value="1" onChange={vi.fn()}>
        <MenuItem value="1">Option 1</MenuItem>
      </SelectSettingItem>,
    );

    expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-describedby");
  });
});
