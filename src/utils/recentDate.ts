const DAY_MS = 24 * 60 * 60 * 1000;

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/**
 * Formats a date as short as it stays clear: the time today, a word for yesterday, month and
 * day within this year, and the year too for any other.
 *
 * @param date - The date, shown in local time.
 * @param today - Any moment of the current day, in milliseconds.
 * @param language - The language to format in.
 * @param yesterday - The word for yesterday.
 * @returns The text, empty for a date that cannot be read.
 */
export const formatRecentDate = (
  date: Date,
  today: number,
  language: string,
  yesterday: string,
): string => {
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  // Rounded, as a day on which the clocks change has 23 or 25 hours.
  const daysAgo = Math.round((startOfDay(today) - startOfDay(date.getTime())) / DAY_MS);
  if (daysAgo === 0) {
    return date.toLocaleTimeString(language, { hour: "numeric", minute: "2-digit" });
  }
  if (daysAgo === 1) {
    return yesterday;
  }
  const isThisYear = date.getFullYear() === new Date(today).getFullYear();
  return date.toLocaleDateString(language, {
    ...(!isThisYear && { year: "numeric" }),
    month: "numeric",
    day: "numeric",
  });
};
