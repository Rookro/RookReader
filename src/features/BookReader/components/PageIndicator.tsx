import { Box, OutlinedInput, Typography } from "@mui/material";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { useViewShown } from "../../../hooks/useViewShown";
import { isBareEscape, isComposing } from "../../../input/guards";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { lastShownPageIndex, setImageIndex } from "../slice";
import { parsePageNumber } from "../utils/pageNumber";
import { TOOLBAR_BOX_LOOK } from "./toolbarBoxLook";

const SAME_CELL = { gridArea: "1 / 1" } as const;

/**
 * The dash of a range of pages, drawn at half the height of the digits. The character itself is
 * made for small letters and stands lower, in each font at another height.
 */
const Dash = () => (
  <Box
    component="span"
    sx={{
      display: "inline-block",
      // Its lower edge, not its text, then stands on the line that `verticalAlign` moves from.
      overflow: "hidden",
      width: "0.28em",
      height: "max(1px, 0.08em)",
      verticalAlign: "0.32em",
      bgcolor: "currentColor",
    }}
  >
    {/* For screen readers. */}
    <span style={{ fontSize: 0 }}>-</span>
  </Box>
);

/** The text `2 - 3`, or `4` without a second page. */
const Pages = ({ first, last }: { first: string; last?: string }) => (
  <>
    {first}
    {last !== undefined && (
      <>
        {" "}
        <Dash /> {last}
      </>
    )}
  </>
);

/** What stands on each side of the numbers in the box, in px. */
const BOX_PADDING = 8;
/** What parts the box from the number of pages. */
const COUNT_GAP = "0.3em";

/** Props for {@link PageNumberBox}. */
interface PageNumberBoxProps {
  /** The first page on screen, from 1. */
  first: number;
  /** The second page of a spread on screen. */
  last?: number;
  /** The number of pages. */
  count: number;
}

/**
 * The box with the pages on screen. With the focus it is a field for the number of the page to go
 * to.
 */
function PageNumberBox({ first, last, count }: PageNumberBoxProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  /** The number being typed, or null while the box shows the pages. */
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isEditing = draft !== null;
  const digits = String(count).length;

  // Neither has to come with a blur: leaving full screen keeps the focus, and a hidden view gets no
  // event.
  const isFullscreen = useAppSelector((state) => state.view.isFullscreen);
  const isShown = useViewShown();
  // biome-ignore lint/correctness/useExhaustiveDependencies: cancels when one of them changes.
  useEffect(() => {
    setDraft(null);
    inputRef.current?.blur();
  }, [isFullscreen, isShown]);

  const handleFocus = () => {
    // The focus also comes back from another window, to a number that is half typed.
    if (!isEditing) {
      setDraft(String(first));
      inputRef.current?.select();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    // The browser would place the caret after the focus and so undo the selection.
    if (e.button === 0 && !isEditing) {
      e.preventDefault();
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (isComposing(e.nativeEvent)) {
      return;
    }
    if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      e.preventDefault();
      const page = parsePageNumber(e.currentTarget.value, count);
      if (page !== null) {
        dispatch(setImageIndex(page - 1));
      }
      // The keys turn pages again.
      e.currentTarget.blur();
    } else if (isBareEscape(e)) {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  return (
    <Tooltip
      title={
        isEditing
          ? ""
          : t(
              isNovel
                ? "book-reader.page-number.section-hint"
                : "book-reader.page-number.page-hint",
            )
      }
      describeChild
      placement="top"
    >
      <Box
        data-testid="page-number-box"
        sx={{
          position: "relative",
          height: 24,
          // As wide as a spread wherever one can come, so that it stays while pages are turned.
          flex: enableSpread && !isNovel ? "1" : `0 0 calc(${digits}ch + ${2 * BOX_PADDING}px)`,
        }}
      >
        <OutlinedInput
          value={draft ?? String(first)}
          onChange={(e) => setDraft(e.target.value)}
          onMouseDown={handleMouseDown}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          onBlur={(e) => {
            // It stays the active element when only the window lost the focus.
            if (document.activeElement !== e.currentTarget) {
              setDraft(null);
            }
          }}
          inputRef={inputRef}
          fullWidth
          inputProps={{
            "aria-label": t(
              isNovel
                ? "book-reader.page-number.section-label"
                : "book-reader.page-number.page-label",
              { total: count },
            ),
            autoComplete: "off",
            inputMode: "numeric",
          }}
          sx={{
            // Out of the layout: a field asks for the width of 20 characters.
            position: "absolute",
            inset: 0,
            ...(isEditing ? { bgcolor: "background.default" } : TOOLBAR_BOX_LOOK),
            "& .MuiOutlinedInput-input": {
              boxSizing: "border-box",
              height: "100%",
              padding: `0 ${BOX_PADDING}px`,
              textAlign: "center",
              fontVariantNumeric: "tabular-nums",
              ...(!isEditing && {
                color: "transparent",
                "&::selection": { color: "transparent", backgroundColor: "transparent" },
              }),
            },
          }}
        />
        {!isEditing && (
          // Laid over the field. Not hidden from screen readers: the field has only the first page.
          <Box
            component="span"
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <span>
              <Pages first={String(first)} last={last?.toString()} />
            </span>
          </Box>
        )}
      </Box>
    </Tooltip>
  );
}

/**
 * Tells which pages are on screen, such as `4 / 10`, or `2 - 3 / 10` for a spread, and goes to a
 * page whose number is typed.
 *
 * Its width is that of the longest text the open book can have, so that the slider beside it
 * keeps its length. Kept apart from the slider, which does not follow the spread flag.
 */
export default function PageIndicator() {
  const count = useAppSelector((state) => state.reader.entries.length);
  const first = useAppSelector((state) => state.reader.index);
  const last = useAppSelector((state) => lastShownPageIndex(state.reader));

  const anyPage = "0".repeat(String(count).length);

  return (
    <Box
      sx={{
        display: "grid",
        flexShrink: 0,
        whiteSpace: "nowrap",
        // Digits of one width, as the reserved text stands for any page.
        fontVariantNumeric: "tabular-nums",
        // About half a space: whole ones pull the numbers apart.
        wordSpacing: "-0.14em",
      }}
    >
      <Typography
        aria-hidden
        sx={{ ...SAME_CELL, display: "flex", columnGap: COUNT_GAP, visibility: "hidden" }}
      >
        <Box component="span" sx={{ paddingX: `${BOX_PADDING}px` }}>
          <Pages first={anyPage} last={anyPage} />
        </Box>
        <span>{` / ${count}`}</span>
      </Typography>
      <Typography
        component="div"
        sx={{
          ...SAME_CELL,
          display: "flex",
          alignItems: "center",
          justifyContent: "end",
          columnGap: COUNT_GAP,
        }}
        data-testid="page-indicator"
      >
        {count > 1 ? (
          <PageNumberBox
            first={first + 1}
            last={last > first ? last + 1 : undefined}
            count={count}
          />
        ) : (
          <span>{count === 0 ? 0 : first + 1}</span>
        )}
        <Box component="span" sx={{ color: "text.secondary" }}>{` / ${count}`}</Box>
      </Typography>
    </Box>
  );
}
