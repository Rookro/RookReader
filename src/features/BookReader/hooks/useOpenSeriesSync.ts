import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { clearOpenSeries, fetchOpenSeries, selectOpenSeriesId } from "../openSeriesSlice";

/**
 * Keeps the volumes of the open book's series loaded.
 *
 * Mounted by the reader rather than by the Series tab: whether that tab stays after a volume
 * failed to open depends on the list, also while another tab is selected.
 */
export function useOpenSeriesSync(): void {
  const dispatch = useAppDispatch();
  const seriesId = useAppSelector(selectOpenSeriesId);

  useEffect(() => {
    if (seriesId !== null) {
      dispatch(fetchOpenSeries(seriesId));
    } else {
      dispatch(clearOpenSeries());
    }
  }, [dispatch, seriesId]);
}
