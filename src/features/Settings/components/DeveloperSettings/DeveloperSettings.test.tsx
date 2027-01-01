import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../../test/utils";
import DeveloperSettings from "./DeveloperSettings";

describe("DeveloperSettings", () => {
  it("should render the log settings", async () => {
    renderWithProviders(<DeveloperSettings />);

    await waitFor(() => {
      expect(screen.getByText(/Log Directory/i)).toBeInTheDocument();
    });

    // "Log Level" might appear in primary text and description
    expect(screen.getAllByText(/Log Level/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Experimental Features/i)).not.toBeInTheDocument();
  });
});
