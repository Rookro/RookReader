import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { useElementSize } from "../../../hooks/useElementSize";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setActiveView } from "../slice";
import MainContent from "./MainView";

// The real reader needs the whole reading stack; this one has a tooltip like its toolbar's.
vi.mock("../../BookReader/components/BookReader", async () => {
  const { default: Tooltip } = await import("../../../components/ui/Tooltip");
  return {
    default: () => (
      <Tooltip title="Reader tip">
        <button type="button">reader button</button>
      </Tooltip>
    ),
  };
});
vi.mock("../../../hooks/useElementSize");

const books = [1, 2].map((id) =>
  createMockBookWithState({ id, displayName: `Book ${id}`, filePath: `/b/${id}.zip` }),
);

/** The texts of the tooltips shown. The view switched to may show its keyboard tooltip. */
const tooltipTexts = () => screen.queryAllByRole("tooltip").map((tooltip) => tooltip.textContent);
const noTooltip = (text: string) => () => expect(tooltipTexts()).not.toContain(text);

describe("tooltips across a view switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAllBooksWithState).mockResolvedValue(books);
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  const renderIn = async (view: "reader" | "bookshelf") => {
    const state = createBasePreloadedState();
    state.view.activeView = view;
    state.collection = { ...state.collection, books, status: "succeeded" };
    const result = renderWithProviders(<MainContent />, { preloadedState: state });
    await waitFor(() => expect(api.getAllBooksWithState).toHaveBeenCalled());
    await act(async () => {});
    return result;
  };

  /** Shows the reader's tooltip, then switches to the bookshelf with the pointer resting on it. */
  const switchFromReaderTooltip = async () => {
    const user = userEvent.setup();
    const result = await renderIn("reader");
    await user.hover(screen.getByRole("button", { name: "Reader tip" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Reader tip");

    act(() => {
      result.store.dispatch(setActiveView("bookshelf", true));
    });
    return result;
  };

  it("closes the reader's tooltip when the bookshelf is shown", async () => {
    await switchFromReaderTooltip();

    await waitFor(noTooltip("Reader tip"));
  });

  it("closes the return-to-reader tooltip when the reader is shown", async () => {
    const user = userEvent.setup();
    const { store } = await renderIn("bookshelf");
    await user.hover(screen.getByTestId("return-to-reader"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Return to reader");

    act(() => {
      store.dispatch(setActiveView("reader", true));
    });

    await waitFor(noTooltip("Return to reader (L)"));
  });

  it("does not bring the reader's tooltip back on switching back", async () => {
    const { store } = await switchFromReaderTooltip();
    await waitFor(noTooltip("Reader tip"));

    act(() => {
      store.dispatch(setActiveView("reader", true));
    });
    await act(async () => {});

    noTooltip("Reader tip")();
  });
});
