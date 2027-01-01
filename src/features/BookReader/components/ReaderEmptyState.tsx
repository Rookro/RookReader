import FolderOpen from "@mui/icons-material/FolderOpen";
import InsertDriveFileOutlined from "@mui/icons-material/InsertDriveFileOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { Button, Stack, Typography } from "@mui/material";
import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { useTranslation } from "react-i18next";
import BookshelfIcon from "../../../components/ui/BookshelfIcon";
import { useAppDispatch } from "../../../store/store";
import { setActiveView } from "../../MainView/slice";
import { openBook } from "../slice";

const ROUND = { borderRadius: 50 } as const;

/**
 * Offers to open a book, laid over the reading area while there is none.
 *
 * It lets pointer events through beside its buttons, so the reader underneath behaves as it does
 * without it.
 */
export default function ReaderEmptyState() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  const chooseBook = async (directory: boolean) => {
    try {
      const path = await open({ multiple: false, directory });
      if (path !== null) {
        dispatch(openBook({ path, origin: null }));
      }
    } catch (e) {
      error(`Failed to open the file selection dialog: ${String(e)}`);
    }
  };

  return (
    <Stack
      sx={{
        position: "absolute",
        inset: 0,
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        padding: 2,
        textAlign: "center",
        color: "text.secondary",
        pointerEvents: "none",
      }}
    >
      <MenuBookOutlined sx={{ fontSize: 48 }} />
      <Stack
        direction="row"
        sx={{
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 1,
          marginY: 1,
          pointerEvents: "auto",
        }}
      >
        <Button
          variant="contained"
          startIcon={<InsertDriveFileOutlined />}
          sx={ROUND}
          onClick={() => void chooseBook(false)}
        >
          {t("book-reader.empty-state.open-file")}
        </Button>
        <Button
          variant="outlined"
          startIcon={<FolderOpen />}
          sx={ROUND}
          onClick={() => void chooseBook(true)}
        >
          {t("book-reader.empty-state.open-folder")}
        </Button>
        <Button
          variant="outlined"
          startIcon={<BookshelfIcon />}
          sx={ROUND}
          // A button pressed with Enter or Space clicks with detail 0.
          onClick={(e) => dispatch(setActiveView("bookshelf", e.detail === 0))}
        >
          {t("book-reader.empty-state.move-to-bookshelf")}
        </Button>
      </Stack>
      <Typography variant="body2">{t("book-reader.empty-state.drop")}</Typography>
      <Typography variant="body2">{t("book-reader.empty-state.formats")}</Typography>
    </Stack>
  );
}
