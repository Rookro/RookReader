import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { Box, Slider, Stack, Typography } from "@mui/material";
import { createTheme, type Theme, ThemeProvider, useTheme } from "@mui/material/styles";
import rtlPlugin from "@mui/stylis-plugin-rtl";
import { type SyntheticEvent, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { prefixer } from "stylis";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { useReadingDirection } from "../hooks/useReadingDirection";
import { setImageIndex } from "../slice";

// One cache per direction for the app's lifetime: a new cache would insert its styles again.
const rtlCache = createCache({ key: "muirtl", stylisPlugins: [prefixer, rtlPlugin] });
const ltrCache = createCache({ key: "muiltr", stylisPlugins: [prefixer] });

/**
 * Control Slider Component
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
      // In two-page spread mode, `index + 1` is the facing page of the spread already on screen,
      // so `useSpreadPairing` snaps it straight back to `index`. Step past the spread on a
      // keyboard single-page increment instead. Read via store so flipping `isSpreadDisplayed`
      // never re-renders the slider.
      const { isSpreadDisplayed } = store.getState().reader;
      const next =
        event.type === "keydown" && isSpreadDisplayed && value === index + 1 ? index + 2 : value;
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

  return (
    <Stack
      direction="row"
      sx={{
        justifyContent: "center",
        alignItems: "center",
        margin: "2px 2px 2px 20px",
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
            disabled={entries.length === 0}
            data-testid="control-slider"
          />
          <Box
            sx={{
              width: "auto",
              minWidth: "5em",
              marginLeft: "10px",
              marginRight: "10px",
            }}
          >
            <Typography align="right" data-testid="page-indicator">
              {entries.length === 0 ? 0 : index + 1}/{entries.length}
            </Typography>
          </Box>
        </ThemeProvider>
      </CacheProvider>
    </Stack>
  );
}
