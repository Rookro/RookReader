import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { formatErrorReason } from "../../../components/ui/errorMessages";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { addBooksToBookshelf } from "../slice";

/**
 * Adds books to the collection shown — and to the series shown, if one is open — and tells
 * the user how it went.
 *
 * @returns A function taking the paths to add; it resolves once the result is shown.
 */
export function useAddBooksToBookshelf() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const collectionId = useAppSelector((state) => state.collection.selectedId);
  const seriesId = useAppSelector((state) => state.series.selectedId);
  const { showNotification } = useNotification();

  return useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) {
        return;
      }
      const action = await dispatch(addBooksToBookshelf({ collectionId, seriesId, paths }));
      // Narrows the action; the thunk does not reject for a single path.
      if (!addBooksToBookshelf.fulfilled.match(action)) {
        return;
      }
      const { added, alreadyThere, failures } = action.payload;
      const lines: string[] = [];
      if (added > 0) {
        lines.push(t("bookshelf.book-addition.result.added", { count: added }));
      }
      if (alreadyThere > 0) {
        lines.push(t("bookshelf.book-addition.result.already-there", { count: alreadyThere }));
      }
      if (failures.length > 0) {
        lines.push(t("bookshelf.book-addition.result.not-added", { count: failures.length }));
        lines.push(...new Set(failures.map((code) => formatErrorReason(t, code))));
      }
      showNotification(lines.join("\n"), failures.length > 0 ? "error" : "info");
    },
    [collectionId, seriesId, dispatch, showNotification, t],
  );
}
