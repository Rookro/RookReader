import DeleteOutlined from "@mui/icons-material/DeleteOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import LibraryAddOutlined from "@mui/icons-material/LibraryAddOutlined";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Paper,
  Typography,
} from "@mui/material";
import { open as openFilePicker } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../../bindings/api";
import { dropTargetActiveSx } from "../../../../components/ui/DropOverlay";
import { useDragDropEvent } from "../../../../hooks/useDragDropEvent";

/** Props for the BookAdditionToBookshelfDialog component */
export interface BookAdditionToBookshelfProps {
  /** The line that tells where the books go, such as "Adding to: Manga". */
  destination: string;
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** Callback to add books to the bookshelf. */
  onAddBooks: (paths: string[]) => void;
  /** Callback to close the dialog. */
  onClose: () => void;
}

/** Dialog for adding books to a bookshelf */
export default function BookAdditionToBookshelfDialog({
  destination,
  open,
  onAddBooks,
  onClose,
}: BookAdditionToBookshelfProps) {
  const { t } = useTranslation();
  const destinationId = useId();
  const [filePaths, setFilePaths] = useState<string[]>([]);
  /** The listed paths known to be folders. */
  const [folders, setFolders] = useState<ReadonlySet<string>>(new Set());
  const [isDragActive, setIsDragActive] = useState(false);
  const selectButtonRef = useRef<HTMLButtonElement>(null);
  const removeButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusIndexRef = useRef<number | null>(null);

  useEffect(() => {
    const removedIndex = pendingFocusIndexRef.current;
    if (removedIndex === null) return;
    pendingFocusIndexRef.current = null;
    if (filePaths.length === 0) {
      selectButtonRef.current?.focus();
      return;
    }
    const nextIndex = Math.min(removedIndex, filePaths.length - 1);
    removeButtonRefs.current.get(filePaths[nextIndex])?.focus();
  }, [filePaths]);

  const markFolders = useCallback((paths: string[]) => {
    if (paths.length > 0) {
      setFolders((prev) => new Set([...prev, ...paths]));
    }
  }, []);

  const handleOpenDialog = useCallback(
    async (directory: boolean) => {
      try {
        const selected = await openFilePicker({ multiple: true, directory });
        const paths = typeof selected === "string" ? [selected] : (selected ?? []);
        setFilePaths((prev) => [...new Set([...prev, ...paths])]);
        if (directory) {
          markFolders(paths);
        }
      } catch (e) {
        error(`Failed to open the file selection dialog: ${e}`);
      }
    },
    [markFolders],
  );

  const handleDragged = useCallback(() => {
    if (open) {
      setIsDragActive(true);
    }
  }, [open]);

  const handleDropped = useCallback(
    (paths: string[]) => {
      if (open) {
        setIsDragActive(false);
        if (paths && paths.length > 0) {
          setFilePaths((prev) => [...new Set([...prev, ...paths])]);
          api
            .filterDirectories(paths)
            .then(markFolders)
            .catch((e) => error(`Failed to tell the dropped folders from the files: ${e}`));
        }
      }
    },
    [open, markFolders],
  );

  const handleLeft = useCallback(() => {
    if (open) {
      setIsDragActive(false);
    }
  }, [open]);

  useDragDropEvent({
    onDrag: handleDragged,
    onDrop: handleDropped,
    onLeave: handleLeft,
    enabled: open,
  });

  const handleClose = useCallback(() => {
    pendingFocusIndexRef.current = null;
    setFilePaths([]);
    setFolders(new Set());
    setIsDragActive(false);
    onClose();
  }, [onClose]);

  const handleCreate = useCallback(() => {
    onAddBooks(filePaths);
    handleClose();
  }, [filePaths, onAddBooks, handleClose]);

  const handleRemoveFile = useCallback((pathToRemove: string, index: number) => {
    pendingFocusIndexRef.current = index;
    setFilePaths((prev) => prev.filter((path) => path !== pathToRemove));
  }, []);

  return (
    <Dialog open={open} onClose={handleClose} fullWidth aria-describedby={destinationId}>
      <DialogTitle>{t("bookshelf.book-addition.title")}</DialogTitle>

      <DialogContent>
        <Typography id={destinationId} variant="body2" noWrap title={destination} gutterBottom>
          {destination}
        </Typography>
        <Box
          sx={[
            (theme) => ({
              padding: 3,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1,
              textAlign: "center",
              // The outlined input's border colour.
              border: `2px dashed ${theme.palette.mode === "light" ? "rgba(0, 0, 0, 0.23)" : "rgba(255, 255, 255, 0.23)"}`,
              borderRadius: 2,
              backgroundColor: "transparent",
            }),
            isDragActive && dropTargetActiveSx,
          ]}
        >
          <LibraryAddOutlined
            sx={{ fontSize: 40, color: isDragActive ? "primary.main" : "text.secondary" }}
          />
          <Typography variant="body1">{t("bookshelf.book-addition.drag-drop")}</Typography>
          <Typography variant="body2" color="textSecondary">
            {t("bookshelf.book-addition.or")}
          </Typography>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 1,
              marginTop: 1,
            }}
          >
            <Button
              ref={selectButtonRef}
              variant="outlined"
              onClick={() => void handleOpenDialog(false)}
            >
              {t("bookshelf.book-addition.select-file")}
            </Button>
            <Button variant="outlined" onClick={() => void handleOpenDialog(true)}>
              {t("bookshelf.book-addition.select-folder")}
            </Button>
          </Box>
          <Typography variant="caption" color="textSecondary">
            {t("bookshelf.book-addition.folder-hint")}
          </Typography>
        </Box>

        {filePaths.length > 0 && (
          <Box sx={{ marginTop: 2 }}>
            <Typography variant="subtitle2" color="textSecondary" gutterBottom>
              {t("bookshelf.book-addition.selected-items", { count: filePaths.length })}
            </Typography>
            <Paper
              variant="outlined"
              sx={{
                maxHeight: 160,
                overflowY: "auto",
                bgcolor: "background.default",
              }}
            >
              <List dense disablePadding>
                {filePaths.map((path, index) => {
                  const fileName = path.split(/[/\\]/).pop() || path;
                  return (
                    <ListItem
                      key={path}
                      divider
                      secondaryAction={
                        <IconButton
                          ref={(el) => {
                            if (el) {
                              removeButtonRefs.current.set(path, el);
                            } else {
                              removeButtonRefs.current.delete(path);
                            }
                          }}
                          edge="end"
                          size="small"
                          onClick={() => handleRemoveFile(path, index)}
                          aria-label={t("bookshelf.book-addition.remove-file", { name: fileName })}
                        >
                          <DeleteOutlined fontSize="small" />
                        </IconButton>
                      }
                    >
                      <ListItemIcon sx={{ minWidth: 36 }}>
                        {folders.has(path) ? (
                          <FolderOutlined fontSize="small" />
                        ) : (
                          <InsertDriveFileOutlined fontSize="small" />
                        )}
                      </ListItemIcon>
                      <ListItemText
                        primary={fileName}
                        secondary={path}
                        slotProps={{
                          primary: {
                            variant: "body2",
                            noWrap: true,
                            title: fileName,
                          },
                          secondary: {
                            variant: "caption",
                            noWrap: true,
                            title: path,
                          },
                        }}
                      />
                    </ListItem>
                  );
                })}
              </List>
            </Paper>
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={handleClose} sx={{ color: "text.secondary" }}>
          {t("bookshelf.book-addition.cancel-button")}
        </Button>
        <Button variant="contained" disabled={filePaths.length < 1} onClick={handleCreate}>
          {t("bookshelf.book-addition.ok-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
