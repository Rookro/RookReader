import AutoAwesomeMotion from "@mui/icons-material/AutoAwesomeMotion";
import Close from "@mui/icons-material/Close";
import Delete from "@mui/icons-material/Delete";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import LocalOffer from "@mui/icons-material/LocalOffer";
import { Box, Button, Divider, IconButton, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";

interface FloatingActionBarProps {
  /** The bar itself, while it is shown */
  ref?: React.Ref<HTMLDivElement>;
  /** Number of selected items */
  selectionCount: number;
  /** Callback to clear selection */
  onClear: () => void;
  /** Callback to open collections dialog */
  onSetCollections: () => void;
  /** Callback to open series dialog */
  onSetSeries: () => void;
  /** Callback to open tags dialog */
  onSetTags: () => void;
  /** Callback to open delete dialog */
  onDelete: () => void;
}

/**
 * A floating action bar that appears when items are selected.
 */
export default function FloatingActionBar({
  ref,
  selectionCount,
  onClear,
  onSetCollections,
  onSetTags,
  onSetSeries,
  onDelete,
}: FloatingActionBarProps) {
  const { t } = useTranslation();

  if (selectionCount === 0) return null;

  return (
    <Box
      sx={{
        position: "absolute",
        bottom: 16,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        paddingX: 2,
        zIndex: 10,
        // As wide as the grid, this box lies over the grid size slider.
        pointerEvents: "none",
      }}
    >
      <Paper
        ref={ref}
        elevation={4}
        sx={{
          paddingX: 2,
          paddingY: 1,
          borderRadius: 3,
          display: "flex",
          alignItems: "center",
          gap: 2,
          bgcolor: "primary.main",
          color: "primary.contrastText",
          pointerEvents: "auto",
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {t("bookshelf.selection.count", { count: selectionCount })}
        </Typography>
        <Divider orientation="vertical" flexItem sx={{ borderColor: "primary.contrastText" }} />
        <Button
          size="small"
          color="inherit"
          startIcon={<LibraryBooks />}
          onClick={onSetCollections}
        >
          {t("bookshelf.collection.set-title")}
        </Button>
        <Button
          size="small"
          color="inherit"
          startIcon={<AutoAwesomeMotion />}
          onClick={onSetSeries}
        >
          {t("bookshelf.series.set-series")}
        </Button>
        <Button size="small" color="inherit" startIcon={<LocalOffer />} onClick={onSetTags}>
          {t("bookshelf.tag.set-tags")}
        </Button>
        <Button size="small" color="inherit" startIcon={<Delete />} onClick={onDelete}>
          {t("bookshelf.remove-book", { count: selectionCount })}
        </Button>
        <Tooltip title={t("bookshelf.selection.clear")}>
          <IconButton
            size="small"
            color="inherit"
            onClick={onClear}
            aria-label={t("bookshelf.selection.clear")}
          >
            <Close fontSize="small" />
          </IconButton>
        </Tooltip>
      </Paper>
    </Box>
  );
}
