import CoverImage from "../../../components/ui/CoverImage";
import type { BookWithState } from "../../../domain/entities";
import { readingPosition, readShare } from "../../../utils/readingPosition";
import PictureRowContent from "../../SidePane/components/PictureRowContent";

/** Props for {@link BookRowContent}. */
export interface BookRowContentProps {
  /** The book the row stands for. */
  book: BookWithState;
  /** The text below the title at the right. */
  captionEnd?: string;
}

/** What the row of a book holds: its cover, its title and how far it was read. */
export default function BookRowContent({ book, captionEnd = "" }: BookRowContentProps) {
  const position = readingPosition(book);
  return (
    <PictureRowContent
      picture={
        <CoverImage
          thumbnailPath={book.thumbnailPath}
          alt=""
          sx={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      }
      title={book.displayName}
      captionStart={
        position === null
          ? ""
          : position.kind === "page"
            ? `${position.page} / ${position.total}`
            : `${position.percent}%`
      }
      captionEnd={captionEnd}
      share={position === null ? null : readShare(book)}
    />
  );
}
