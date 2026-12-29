import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { Slider, Stack } from "@mui/material";
import { createTheme, type Theme, ThemeProvider, useTheme } from "@mui/material/styles";
import rtlPlugin from "@mui/stylis-plugin-rtl";
import { type KeyboardEvent, type SyntheticEvent, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { prefixer } from "stylis";
import { isBareEscape, isComposing } from "../../../input/guards";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { useReadingDirection } from "../hooks/useReadingDirection";
import { lastShownPageIndex, setImageIndex } from "../slice";
import PageIndicator from "./PageIndicator";

// One cache per direction for the app's lifetime: a new cache would insert its styles again.
const rtlCache = createCache({ key: "muirtl", stylisPlugins: [prefixer, rtlPlugin] });
const ltrCache = createCache({ key: "muiltr", stylisPlugins: [prefixer] });

/** The handle with its halo while it is dragged reaches this far beyond the slider's end, in px. */
const HANDLE_REACH = 24;
/** What stays free beside the handle itself, 10 px wide on each side; the number keeps the same. */
const EDGE_GAP = HANDLE_REACH - 10;

/**
 * The slider that goes to any page, with the page number beside it.
 */
export default function ControlSlider() {
  const { t } = useTranslation();
  const entries = useAppSelector((state) => state.reader.entries);
  const index = useAppSelector((state) => state.reader.index);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const appTheme = useTheme();
  // Follows the novel's detected writing mode, or the comic setting.
  const isRtl = useReadingDirection() === "rtl";

  const theme = useMemo(() => {
    return createTheme(appTheme, {
      direction: isRtl ? "rtl" : "ltr",
    } as Theme);
  }, [appTheme, isRtl]);

  const handleSliderValueChanged = useCallback(
    (event: Event, value: number, _activeThumb: number) => {
      // One step by key goes on from the last page on screen: `index + 1` can be the facing page,
      // from where `useSpreadPairing` goes straight back. Read via store so that the spread flag
      // never re-renders the slider.
      const next =
        event.type === "keydown" && value === index + 1
          ? lastShownPageIndex(store.getState().reader) + 1
          : value;
      if (next < entries.length) {
        dispatch(setImageIndex(next));
      }
    },
    [dispatch, entries.length, index, store],
  );

  const handleSliderChangeCommitted = useCallback(
    (event: SyntheticEvent | Event, _value: number | number[]) => {
      // Blur the slider after a pointer drag or click commit so subsequent Left/Right arrow keys
      // turn pages via the window shortcut listener instead of stepping the slider 1 page at a
      // time. Keyboard adjustments keep focus on the slider so the user can keep stepping with
      // arrow keys and leave with Tab or Esc.
      const isPointerCommit = event.type === "pointerup" || event.type === "touchend";
      if (isPointerCommit && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [],
  );

  const handleKeyDown = useCallback((e: KeyboardEvent<HTMLElement>) => {
    if (isBareEscape(e) && !isComposing(e.nativeEvent) && e.target instanceof HTMLElement) {
      e.preventDefault();
      // The input inside the slider; `currentTarget` is the slider's root.
      e.target.blur();
    }
  }, []);

  return (
    <Stack
      direction="row"
      sx={{
        alignItems: "center",
        gap: `${HANDLE_REACH}px`,
        padding: `2px ${EDGE_GAP}px 2px ${HANDLE_REACH}px`,
      }}
    >
      <CacheProvider value={isRtl ? rtlCache : ltrCache}>
        <ThemeProvider theme={theme}>
          <Slider
            aria-label={t("book-reader.page-slider")}
            value={index}
            defaultValue={1}
            step={1}
            min={0}
            max={entries.length - 1}
            onChange={handleSliderValueChanged}
            onChangeCommitted={handleSliderChangeCommitted}
            onKeyDown={handleKeyDown}
            disabled={entries.length === 0}
            data-testid="control-slider"
          />
        </ThemeProvider>
      </CacheProvider>
      {/* Outside the slider's cache, whose right-to-left styles would turn it around. */}
      <PageIndicator />
    </Stack>
  );
}
