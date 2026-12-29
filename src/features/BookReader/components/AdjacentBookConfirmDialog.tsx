import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { Direction } from "../utils/AdjacentBookResolver";

/** The book the dialog asks about. */
export interface AdjacentBookRequest {
  /** The display name of the book to open. */
  title: string;
  /** Whether the book comes after or before the open one. */
  direction: Direction;
  /** Whether the book is the adjacent volume of the open book's series. */
  fromSeries: boolean;
}

/** Props for the AdjacentBookConfirmDialog component. */
export interface AdjacentBookConfirmDialogProps {
  /** The book to ask about; null closes the dialog. */
  request: AdjacentBookRequest | null;
  /** Callback when the user confirms opening the book. */
  onConfirm: () => void;
  /** Callback when the user cancels. */
  onCancel: () => void;
}

const sameRequest = (a: AdjacentBookRequest | null, b: AdjacentBookRequest): boolean =>
  a !== null && a.title === b.title && a.direction === b.direction && a.fromSeries === b.fromSeries;

/**
 * Confirmation dialog shown before opening the adjacent book in "ask" mode.
 */
export default function AdjacentBookConfirmDialog({
  request,
  onConfirm,
  onCancel,
}: AdjacentBookConfirmDialogProps) {
  const { t } = useTranslation();
  // The dialog fades out after `request` turns null: keep showing the last one meanwhile.
  const [lastRequest, setLastRequest] = useState<AdjacentBookRequest | null>(request);
  if (request && !sameRequest(lastRequest, request)) {
    setLastRequest(request);
  }
  const shown = request ?? lastRequest;

  return (
    <Dialog open={request !== null} onClose={onCancel}>
      {shown && (
        <DialogTitle>
          {t(
            shown.direction === "next"
              ? "book-reader.adjacent-book.confirm.title-next"
              : "book-reader.adjacent-book.confirm.title-previous",
          )}
        </DialogTitle>
      )}

      {shown && (
        <DialogContent>
          <DialogContentText>
            <Box component="span" sx={{ whiteSpace: "pre-wrap" }}>
              <Trans
                i18nKey={
                  shown.fromSeries
                    ? shown.direction === "next"
                      ? "book-reader.adjacent-book.confirm.message-series-next"
                      : "book-reader.adjacent-book.confirm.message-series-previous"
                    : "book-reader.adjacent-book.confirm.message"
                }
                values={{ title: shown.title }}
                components={{
                  bold: <Box component="span" sx={{ fontWeight: "bold", color: "text.primary" }} />,
                }}
              />
            </Box>
          </DialogContentText>
        </DialogContent>
      )}

      <DialogActions
        // A page key held at the end of the book is still down when the dialog appears; it
        // would activate the focused button.
        onKeyDown={(e) => {
          if (e.repeat && (e.key === " " || e.key === "Enter")) {
            e.preventDefault();
          }
        }}
        sx={{ paddingBottom: 3, paddingRight: 3 }}
      >
        <Button onClick={onCancel} sx={{ color: "text.secondary" }}>
          {t("book-reader.adjacent-book.confirm.cancel")}
        </Button>
        <Button onClick={onConfirm} variant="contained" autoFocus>
          {t("book-reader.adjacent-book.confirm.open")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
