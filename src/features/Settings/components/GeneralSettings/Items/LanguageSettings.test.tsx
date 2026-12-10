import { emit } from "@tauri-apps/api/event";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { testI18n as i18n, renderWithProviders } from "../../../../../test/utils";
import LanguageSettings from "./LanguageSettings";

describe("LanguageSettings", () => {
  const user = userEvent.setup();

  it("should change language when a selection is made", async () => {
    renderWithProviders(<LanguageSettings />);

    // Open the select
    const select = screen.getByRole("combobox");
    await user.click(select);

    // The listbox is rendered in a portal
    const listbox = await screen.findByRole("listbox");

    // Select Japanese
    const japaneseOption = within(listbox).getByText(/日本語/i);
    await user.click(japaneseOption);

    expect(i18n.language).toBe("ja-JP");
    // Other windows follow the language through the locale event.
    await waitFor(() => expect(emit).toHaveBeenCalledWith("locale-changed", { language: "ja-JP" }));

    // Switch back to English
    await user.click(screen.getByRole("combobox"));
    const listbox2 = await screen.findByRole("listbox");
    const englishOption = within(listbox2).getByText(/English/i);
    await user.click(englishOption);

    expect(i18n.language).toBe("en-US");
  });

  it("shows a language changed elsewhere", async () => {
    renderWithProviders(<LanguageSettings />);
    expect(screen.getByRole("combobox")).toHaveTextContent("English");

    try {
      await act(() => i18n.changeLanguage("ja-JP"));

      expect(screen.getByRole("combobox")).toHaveTextContent("日本語");
    } finally {
      await act(() => i18n.changeLanguage("en-US"));
    }
  });
});
