import AutoAwesomeMotion from "@mui/icons-material/AutoAwesomeMotion";
import Close from "@mui/icons-material/Close";
import Delete from "@mui/icons-material/Delete";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import LocalOffer from "@mui/icons-material/LocalOffer";
import RemoveCircleOutlineOutlined from "@mui/icons-material/RemoveCircleOutlineOutlined";
import { Box, Button, Divider, IconButton, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";

/** Below it, the full labels do not fit beside a four-digit count. */
const NARROW = "@container (max-width: 789.95px)";

interface ActionButtonProps {
  /** The icon in front of the full label */
  icon: React.ReactNode;
  /** The full label, which is also the button's name */
  label: string;
  /** The text shown instead, without the icon, in a narrow bar */
  shortLabel: string;
  /** Callback for a press */
  onClick: () => void;
}

/** A button of the action bar. */
function ActionButton({ icon, label, shortLabel, onClick }: ActionButtonProps) {
  return (
    <Button
      size="small"
      color="inherit"
      startIcon={icon}
      aria-label={label}
      onClick={onClick}
      sx={{
        textTransform: "none",
        [NARROW]: { minWidth: 0, "& .MuiButton-startIcon": { display: "none" } },
      }}
    >
      <Box component="span" sx={{ [NARROW]: { display: "none" } }}>
        {label}
      </Box>
      <Box component="span" sx={{ display: "none", [NARROW]: { display: "inline" } }}>
        {shortLabel}
      </Box>
    </Button>
  );
}

interface FloatingActionBarProps {
  /** The bar itself, while it is shown */
  ref?: React.Ref<HTMLDivElement>;
  /** Number of selected items */
  selectionCount: number;
  /** Whether a collection is shown, which the removal then takes the books out of */
  isInCollection: boolean;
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
  isInCollection,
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
        paddingX: 1,
        zIndex: 10,
        containerType: "inline-size",
        // As wide as the grid, this box lies over its books.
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
          whiteSpace: "nowrap",
          // With a wide app font it can still be too wide: its last button stays in reach.
          maxWidth: "100%",
          overflowX: "auto",
          "& > *": { flexShrink: 0 },
          [NARROW]: { gap: 1, paddingX: 1.5 },
          bgcolor: "primary.main",
          color: "primary.contrastText",
          pointerEvents: "auto",
        }}
      >
        <Typography variant="body2" sx={{ fontWeight: "bold" }}>
          {t("bookshelf.selection.count", { count: selectionCount })}
        </Typography>
        <Divider orientation="vertical" flexItem sx={{ borderColor: "primary.contrastText" }} />
        <ActionButton
          icon={<LibraryBooks />}
          label={t("bookshelf.collection.set-title")}
          shortLabel={t("bookshelf.collection.title")}
          onClick={onSetCollections}
        />
        <ActionButton
          icon={<AutoAwesomeMotion />}
          label={t("bookshelf.series.set-series")}
          shortLabel={t("bookshelf.series.title")}
          onClick={onSetSeries}
        />
        <ActionButton
          icon={<LocalOffer />}
          label={t("bookshelf.tag.set-tags")}
          shortLabel={t("bookshelf.tag.title")}
          onClick={onSetTags}
        />
        <ActionButton
          icon={isInCollection ? <RemoveCircleOutlineOutlined /> : <Delete />}
          label={t(
            isInCollection ? "bookshelf.remove-from-collection" : "bookshelf.remove-from-library",
          )}
          shortLabel={t(
            isInCollection
              ? "bookshelf.selection.take-out-short"
              : "bookshelf.selection.remove-short",
          )}
          onClick={onDelete}
        />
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
