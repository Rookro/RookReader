import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import SettingRow from "./SettingRow";

describe("SettingRow", () => {
  it("names and describes its control by the visible texts", () => {
    renderWithProviders(
      <SettingRow primaryText="Title" secondaryText="Description">
        {({ labelId, descriptionId }) => (
          <button type="button" aria-labelledby={labelId} aria-describedby={descriptionId}>
            Act
          </button>
        )}
      </SettingRow>,
    );

    const control = screen.getByRole("button", { name: "Title" });
    expect(control).toHaveAccessibleDescription("Description");
  });

  it.each([undefined, ""])("has no description id for the description %j", (secondaryText) => {
    renderWithProviders(
      <SettingRow primaryText="Title" secondaryText={secondaryText}>
        {({ descriptionId }) => <span>{`id: ${descriptionId}`}</span>}
      </SettingRow>,
    );

    expect(screen.getByText("id: undefined")).toBeInTheDocument();
  });

  it("keeps the names of two rows apart", () => {
    const row = (title: string) => (
      <SettingRow primaryText={title}>
        {({ labelId }) => (
          <button type="button" aria-labelledby={labelId}>
            Act
          </button>
        )}
      </SettingRow>
    );
    renderWithProviders(
      <>
        {row("First")}
        {row("Second")}
      </>,
    );

    expect(screen.getByRole("button", { name: "First" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Second" })).toBeInTheDocument();
  });

  it("shows its icon", () => {
    renderWithProviders(
      <SettingRow primaryText="Title" icon={<div data-testid="test-icon" />}>
        {() => null}
      </SettingRow>,
    );

    expect(screen.getByTestId("test-icon")).toBeInTheDocument();
  });
});
