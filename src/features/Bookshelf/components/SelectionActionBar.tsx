import { memo } from "react";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { BookDialogType } from "../hooks/useBookshelfDialogs";
import { clearBookSelection } from "../selectionSlice";
import { selectSelectedBooks, selectSelectionCount } from "../selectors";
import { useBookshelfActions } from "./BookshelfActionsContext";
import FloatingActionBar from "./FloatingActionBar";

/** The floating action bar for the bookshelf selection; only it renders when the count changes. */
const SelectionActionBar = memo(function SelectionActionBar() {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { openDialog } = useBookshelfActions();
  const selectionCount = useAppSelector(selectSelectionCount);
  const { requestGridFocus } = useBookshelfKeyboard();
  const afterCommit = useAfterCommit();

  const openOnSelection = (type: BookDialogType) =>
    openDialog(type, selectSelectedBooks(store.getState()), {
      onSelection: true,
      origin: { kind: "actionBar" },
    });

  return (
    <FloatingActionBar
      selectionCount={selectionCount}
      onClear={() => {
        dispatch(clearBookSelection());
        // The bar goes away with the selection.
        afterCommit(() => requestGridFocus());
      }}
      onSetCollections={() => openOnSelection("set-collections")}
      onSetTags={() => openOnSelection("set-tags")}
      onSetSeries={() => openOnSelection("set-series")}
      onDelete={() => openOnSelection("delete-books")}
    />
  );
});

export default SelectionActionBar;
