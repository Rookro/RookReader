import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import DragIndicator from "@mui/icons-material/DragIndicator";
import { Avatar, IconButton, ListItem, ListItemAvatar, ListItemText } from "@mui/material";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useTranslation } from "react-i18next";
import dummy_thumbnail from "../../../../assets/dummy_thumbnail.svg";
import type { BookWithState } from "../../../../domain/entities";

/** Props for the SortableBookItem component. */
export interface SortableBookItemProps {
  /** The book displayed in this row. */
  book: BookWithState;
  /** Zero-based position of the book in the series list. */
  index: number;
}

/** A draggable series volume row with a keyboard-accessible handle. */
export default function SortableBookItem({ book, index }: SortableBookItemProps) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: book.id,
    attributes: {
      roleDescription: t("bookshelf.series.edit-order.role-description"),
    },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1 : 0,
    opacity: isDragging ? 0.8 : 1,
  };

  return (
    <ListItem
      ref={setNodeRef}
      style={style}
      sx={{
        // Theme tokens resolve only in sx, not in the inline style above.
        bgcolor: isDragging ? "action.hover" : "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        marginBottom: 1,
      }}
      secondaryAction={
        <IconButton
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t("bookshelf.series.edit-order.drag-handle", { name: book.displayName })}
          sx={{
            cursor: "grab",
            "&.Mui-focusVisible": {
              outline: "2px solid",
              outlineColor: "text.primary",
              outlineOffset: 2,
            },
          }}
          disableRipple
        >
          <DragIndicator />
        </IconButton>
      }
    >
      <ListItemAvatar>
        <Avatar
          variant="rounded"
          src={book?.thumbnailPath ? convertFileSrc(book.thumbnailPath) : dummy_thumbnail}
          sx={{
            width: 60,
            height: 80,
            bgcolor: "background.paper",
            "& img": {
              objectFit: "contain",
            },
          }}
        >
          {!book.thumbnailPath && book.displayName.charAt(0)}
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        primary={book.displayName}
        secondary={`# ${index + 1}`}
        slotProps={{
          primary: {
            sx: {
              wordBreak: "break-all",
            },
          },
        }}
        sx={{ marginLeft: 2 }}
      />
    </ListItem>
  );
}
