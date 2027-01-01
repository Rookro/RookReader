import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { RootState } from "../../../../store/store";
import { createMockBookWithState, createMockSeries } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { ErrorCode } from "../../../../types/Error";
import RenameSeriesDialog from "./RenameSeriesDialog";

describe("RenameSeriesDialog", () => {
  const user = userEvent.setup();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderDialog = (
    seriesId: number | null = 1,
    adjust: (state: RootState) => void = () => {},
  ) => {
    const state = createBasePreloadedState();
    state.series.series = [
      createMockSeries({ id: 1, name: "Saga" }),
      createMockSeries({ id: 2, name: "Epic" }),
    ];
    adjust(state);
    return renderWithProviders(
      <RenameSeriesDialog open={true} seriesId={seriesId} onClose={onClose} />,
      { preloadedState: state },
    );
  };
  const nameField = () => screen.getByRole("textbox", { name: "Series name" });
  const saveButton = () => screen.getByRole("button", { name: "Save" });

  it("renames the series and closes", async () => {
    vi.mocked(api.renameSeries).mockResolvedValue(createMockSeries({ id: 1, name: "Chronicle" }));
    const { store } = renderDialog();
    expect(screen.getByRole("dialog", { name: "Rename Series" })).toBeInTheDocument();
    expect(nameField()).toHaveValue("Saga");

    await user.clear(nameField());
    await user.type(nameField(), " Chronicle ");
    await user.click(saveButton());

    expect(api.renameSeries).toHaveBeenCalledExactlyOnceWith(1, "Chronicle");
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(store.getState().series.series.map(({ name }) => name)).toEqual(["Chronicle", "Epic"]);
  });

  it.each([
    ["clears a search by the old name, which would hide its volumes", "saga", ""],
    ["keeps a search that still finds a volume", "dusk", "dusk"],
  ])("in the open series, %s", async (_what, searchText, kept) => {
    vi.mocked(api.renameSeries).mockResolvedValue(createMockSeries({ id: 1, name: "Chronicle" }));
    const { store } = renderDialog(1, (state) => {
      state.series.selectedId = 1;
      state.collection.books = [createMockBookWithState({ displayName: "Dusk", seriesId: 1 })];
      state.collection.searchText = searchText;
    });
    await user.clear(nameField());
    await user.type(nameField(), "Chronicle{Enter}");

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(store.getState().collection.searchText).toBe(kept);
  });

  it("refuses the name of another series", async () => {
    renderDialog();
    await user.clear(nameField());
    await user.type(nameField(), "Epic{Enter}");
    expect(nameField()).toHaveAccessibleDescription("A series with this name already exists.");
    expect(saveButton()).toBeDisabled();
    expect(api.renameSeries).not.toHaveBeenCalled();
  });

  it("closes without a save when nothing changed", async () => {
    renderDialog();
    await user.type(nameField(), "{Enter}");
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(api.renameSeries).not.toHaveBeenCalled();
  });

  it("reports a failure and stays open with the name", async () => {
    vi.mocked(api.renameSeries).mockRejectedValue(new Error("Save failed"));
    const { store } = renderDialog();
    await user.type(nameField(), " 2{Enter}");
    await waitFor(() =>
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "series", code: ErrorCode.other },
      ]),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(nameField()).toHaveValue("Saga 2");
  });

  it.each([["Cancel"], ["Close"]])("closes with %s", async (name) => {
    renderDialog();
    await user.click(screen.getByRole("button", { name }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(api.renameSeries).not.toHaveBeenCalled();
  });

  it("closes instead of opening for a series that is gone", () => {
    renderDialog(99);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
