import { describe, expect, it } from "vitest";
import { formatRecentDate } from "./recentDate";

const NOON = new Date(2026, 11, 28, 12, 0).getTime();
const ja = (date: Date, today = NOON) => formatRecentDate(date, today, "ja-JP", "昨日");
const en = (date: Date, today = NOON) => formatRecentDate(date, today, "en-US", "Yesterday");

describe("formatRecentDate", () => {
  it("gives the time of a moment today", () => {
    const morning = new Date(2026, 11, 28, 9, 21);
    expect(ja(morning)).toBe("9:21");
    // ICU versions differ in the space before AM.
    expect(en(morning)).toMatch(/^9:21\sAM$/);
    expect(ja(new Date(2026, 11, 28, 0, 0))).toBe("0:00");
  });

  it("gives the word for yesterday, also over the turn of the year", () => {
    expect(ja(new Date(2026, 11, 27, 0, 0))).toBe("昨日");
    expect(en(new Date(2026, 11, 27, 23, 59))).toBe("Yesterday");
    expect(en(new Date(2025, 11, 31, 8, 0), new Date(2026, 0, 1).getTime())).toBe("Yesterday");
  });

  it("gives month and day within this year", () => {
    expect(ja(new Date(2026, 11, 24, 8, 0))).toBe("12/24");
    expect(en(new Date(2026, 11, 26, 23, 59))).toBe("12/26");
    expect(ja(new Date(2026, 11, 29, 8, 0))).toBe("12/29");
  });

  it("adds the year of any other year", () => {
    expect(ja(new Date(2025, 10, 3, 8, 0))).toBe("2025/11/3");
    expect(en(new Date(2025, 10, 3, 8, 0))).toBe("11/3/2025");
    expect(ja(new Date(2027, 0, 1, 8, 0), new Date(2026, 11, 31).getTime())).toBe("2027/1/1");
  });

  it("gives nothing for a date that cannot be read", () => {
    expect(ja(new Date(Number.NaN))).toBe("");
  });
});
