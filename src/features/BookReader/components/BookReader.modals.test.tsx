import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isModalOpen } from "../../../input/guards";
import { renderWithProviders } from "../../../test/utils";
import BookReader from "./BookReader";

describe("isModalOpen in the reader", () => {
  it("finds no modal in a rendered reader view", async () => {
    renderWithProviders(<BookReader />);
    // Let the mount's async work (restoreLastBook, the File Navigator's home directory) settle.
    await screen.findByTestId("book-reader");
    await waitFor(() => expect(isModalOpen(document)).toBe(false));
  });
});
