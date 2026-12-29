import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { alpha, Box, OutlinedInput, Stack, type Theme, Typography } from "@mui/material";
import type React from "react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";
import { isBareEscape, isComposing } from "../../../input/guards";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { bookTitleFromPath } from "../../../utils/ArchivePathUtils";
import { usePathBox } from "../hooks/usePathBox";
import { REVERT_ON_LEAVE_ATTR } from "../input/revertOnLeave";
import { openBook } from "../slice";

/** A tint of the toolbar, in either theme. */
const tint = (opacity: number) => (theme: Theme) =>
  alpha(theme.palette.common[theme.palette.mode === "dark" ? "white" : "black"], opacity);

/**
 * How the box looks while it is not edited: what it shows is no path, so it must not look like
 * the path box of the File Navigator, but still like something to click.
 */
const TITLE_LOOK = {
  bgcolor: tint(0.07),
  "&:hover": { bgcolor: tint(0.12) },
  "&&& .MuiOutlinedInput-notchedOutline": { borderColor: "transparent" },
} as const;

/**
 * The toolbar's box with the title of the open book. With the focus it is the book's path, to be
 * copied or replaced by another one.
 */
export default function BookTitleBox() {
  const currentPath = useAppSelector(
    (state) => state.reader.history[state.reader.historyIndex] ?? "",
  );
  // Another path starts anew: with its own text, and without the focus.
  return <PathBox key={currentPath} currentPath={currentPath} />;
}

function PathBox({ currentPath }: { currentPath: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const loadFailed = useAppSelector((state) => state.reader.loadFailed);
  const origin = useAppSelector((state) => state.reader.origin);
  const [isEditing, setIsEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Whether the window lost the focus while the box had it, and neither a press nor a key followed. */
  const wasWindowLeftRef = useRef(false);

  const { handleSubmit, handleBlur } = usePathBox({
    currentPath,
    errorContext: "open-container",
    onPath: (path) => dispatch(openBook({ path, origin: null })),
    onCurrentPath: (input) => {
      if (loadFailed) {
        dispatch(openBook({ path: currentPath, origin }));
      }
      // Another path remounts the box, which drops its focus; the page keys need that here too.
      input.blur();
    },
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    wasWindowLeftRef.current = false;
    if (isBareEscape(e) && !isComposing(e.nativeEvent)) {
      e.preventDefault();
      if (e.currentTarget.value !== currentPath) {
        e.currentTarget.value = currentPath;
      } else {
        e.currentTarget.blur();
      }
    }
  };

  const startEditing = () => {
    setIsEditing(true);
    inputRef.current?.select();
  };

  // The browser would place the caret after the focus and so undo the selection. A press that
  // brings the window back counts as the first one, though the box gets its focus back before it.
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0 && (!isEditing || wasWindowLeftRef.current)) {
      e.preventDefault();
      inputRef.current?.focus();
      startEditing();
    }
    wasWindowLeftRef.current = false;
  };

  const showsTitle = !isEditing && currentPath !== "";

  return (
    <Tooltip
      title={
        showsTitle ? (
          <>
            <Box sx={{ overflowWrap: "anywhere" }}>{currentPath}</Box>
            {t("book-reader.edit-path-hint")}
          </>
        ) : (
          ""
        )
      }
      describeChild
      placement="bottom-start"
      slotProps={{ tooltip: { sx: { maxWidth: "min(800px, 100vw - 16px)" } } }}
    >
      <Box
        component="form"
        onSubmit={handleSubmit}
        sx={{ position: "relative", flexGrow: 1, minWidth: 0 }}
      >
        <OutlinedInput
          name="path"
          defaultValue={currentPath}
          placeholder={t("book-reader.path-placeholder")}
          onMouseDown={handleMouseDown}
          onFocus={startEditing}
          onKeyDown={handleKeyDown}
          onBlur={(e) => {
            setIsEditing(false);
            // Only then it stays the document's active element.
            wasWindowLeftRef.current = document.activeElement === inputRef.current;
            handleBlur(e);
          }}
          inputRef={inputRef}
          size="small"
          fullWidth
          inputProps={{
            "aria-label": t("book-reader.path-label"),
            "data-testid": "reader-path",
            [REVERT_ON_LEAVE_ATTR]: "",
          }}
          sx={{
            ...(isEditing ? { bgcolor: "background.default" } : TITLE_LOOK),
            "& .MuiOutlinedInput-input": {
              padding: "4px 8px",
              // The selection stays when only the window lost the focus.
              ...(showsTitle && {
                color: "transparent",
                "&::selection": { color: "transparent", backgroundColor: "transparent" },
              }),
            },
          }}
        />
        {showsTitle && (
          // Laid over the input, which keeps the path for copying and for screen readers.
          <Stack
            aria-hidden
            direction="row"
            sx={{
              position: "absolute",
              inset: 0,
              alignItems: "center",
              gap: 1,
              paddingX: "10px",
              pointerEvents: "none",
            }}
          >
            <MenuBookOutlined sx={{ fontSize: 18, color: "text.secondary" }} />
            <Typography noWrap data-testid="reader-title">
              {bookTitleFromPath(currentPath)}
            </Typography>
          </Stack>
        )}
      </Box>
    </Tooltip>
  );
}
