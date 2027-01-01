import { alpha, Box, Stack } from "@mui/material";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import type { Tag } from "../../../domain/entities";
import TagChip from "./TagChip";

/** The size of a grid card. */
export type CardSize = "small" | "medium" | "large";

/** Sizes in pixels, and how many dots fit the width of a card. */
const DOTS: Record<CardSize, { dot: number; gap: number; row: number; max: number }> = {
  small: { dot: 11, gap: 3, row: 12, max: 7 },
  medium: { dot: 12, gap: 4, row: 14, max: 9 },
  large: { dot: 13, gap: 5, row: 16, max: 11 },
};

/**
 * The line of a card below its title: a book's tags there, a series' search result. It has the same
 * height with and without content, so the covers of a grid row line up.
 *
 * @param size - The card's size.
 * @returns The styles for its `sx`.
 */
export const cardLine = (size: CardSize) => ({
  height: DOTS[size].row,
  flexShrink: 0,
  marginBottom: "4px",
});

/**
 * How many of a book's tags get a dot; `+N` takes the last place when there are more than fit.
 *
 * @param tagCount - The number of tags.
 * @param size - The card's size.
 * @returns The number of dots, which is also the index `+N` has as a pointer target.
 */
export const dotCount = (tagCount: number, size: CardSize): number =>
  tagCount > DOTS[size].max ? DOTS[size].max - 1 : tagCount;

/** Props for {@link TagDots}. */
export interface TagDotsProps {
  /** The book's tags. */
  tags: Tag[];
  /** The card's size. */
  size: CardSize;
  /** The index of the dot pointed at, or null. */
  pointed: number | null;
  /** Receives the row. */
  rowRef: Ref<HTMLDivElement>;
  /** The row's id, for the cell to refer to. */
  id?: string;
}

/**
 * A book's tags as a row of dots. Each dot and `+N` carry their index as `data-tag-index`, on an
 * area that is easier to hit than the dot. The row keeps its height without tags, so the covers of
 * a grid row line up.
 */
export default function TagDots({ tags, size, pointed, rowRef, id }: TagDotsProps) {
  const { t, i18n } = useTranslation();
  const { dot, gap } = DOTS[size];
  const shown = dotCount(tags.length, size);
  const cellSx = { paddingX: `${gap / 2}px`, paddingY: "5px" };

  return (
    <Stack
      ref={rowRef}
      id={id}
      direction="row"
      {...(tags.length > 0 && {
        role: "img",
        "aria-label": t("bookshelf.card.tags", {
          tags: new Intl.ListFormat(i18n.language, { style: "narrow" }).format(
            tags.map((tag) => tag.name),
          ),
        }),
      })}
      sx={{
        // Above the title, whose scrolling text would take the upper part of the cells.
        position: "relative",
        zIndex: 1,
        width: "fit-content",
        ...cardLine(size),
        alignItems: "center",
        marginLeft: `${-gap / 2}px`,
      }}
    >
      {tags.slice(0, shown).map((tag, index) => (
        <Box key={tag.id} data-tag-index={index} sx={cellSx}>
          <Box
            sx={(theme) => ({
              width: dot,
              height: dot,
              borderRadius: "50%",
              backgroundColor: tag.colorCode,
              // Keeps a pale or a dark dot visible on the card.
              boxShadow: `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.22)}`,
              transform: pointed === index ? "scale(1.3)" : "none",
            })}
          />
        </Box>
      ))}
      {shown < tags.length && (
        <Box data-tag-index={shown} sx={{ ...cellSx, fontSize: 10, lineHeight: 1 }}>
          +{tags.length - shown}
        </Box>
      )}
    </Stack>
  );
}

/** Props for {@link TagNames}. */
export interface TagNamesProps {
  /** The tags to name. */
  tags: Tag[];
  /** Whether the tag at `index` gets a frame. */
  isFramed?: (index: number) => boolean;
}

/** Tags by name, for a card's tooltip. */
export function TagNames({ tags, isFramed }: TagNamesProps) {
  return (
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: "6px" }}>
      {tags.map((tag, index) => (
        <TagChip
          key={tag.id}
          name={tag.name}
          color={tag.colorCode}
          sx={(theme) => ({
            maxWidth: "100%",
            height: "auto",
            minHeight: 20,
            fontSize: "0.7rem",
            fontWeight: "normal",
            ...(isFramed?.(index) && {
              outline: `2px solid ${theme.palette.text.primary}`,
              outlineOffset: "1px",
            }),
            "& .MuiChip-label": {
              paddingX: "7px",
              whiteSpace: "normal",
              overflowWrap: "anywhere",
            },
          })}
        />
      ))}
    </Stack>
  );
}
