import { describe, expect, it } from "bun:test";
import { computeGenreDna, ZERO_DNA } from "../src/lib/genre-dna";
import {
  computeDiversity,
  computeRange,
  isTasteBreakdownCurrent,
  TASTE_SCORE_VERSION,
  parseBoxOffice,
  parseAwardsCount,
} from "../server/src/routes/taste-score";

describe("Genre DNA Engine", () => {
  it("returns ZERO_DNA when entries are empty", () => {
    expect(computeGenreDna([])).toEqual(ZERO_DNA);
  });

  it("handles Sci-Fi properly (maps to mystery axis)", () => {
    const res = computeGenreDna([{ movie: { genres: "Sci-Fi" } }]);
    expect(res.mystery).toBe(100);
    expect(res.action).toBe(0);
  });

  it("handles Action and Sci-Fi together with exact 100% sum", () => {
    const res = computeGenreDna([{ movie: { genres: "Action, Sci-Fi" } }]);
    expect(res.action).toBeGreaterThan(50);
    expect(res.mystery).toBeGreaterThan(30);
    const sum = res.action + res.drama + res.comedy + res.horror + res.thriller + res.mystery;
    expect(sum).toBe(100);
  });

  it("handles Fantasy & Adventure (maps to action axis)", () => {
    const res = computeGenreDna([{ movie: { genres: "Fantasy, Adventure" } }]);
    expect(res.action).toBe(100);
  });

  it("handles Documentary (maps to drama axis)", () => {
    const res = computeGenreDna([{ movie: { genres: "Documentary" } }]);
    expect(res.drama).toBe(100);
  });

  it("distributes across multiple movies with recency sensitivity", () => {
    const entries = [
      { movie: { genres: "Drama" } },
      { movie: { genres: "Drama" } },
      { movie: { genres: "Drama" } },
      { movie: { genres: "Drama" } },
      { movie: { genres: "Drama" } },
      { movie: { genres: "Drama" } },
      { movie: { genres: "Horror" } },
    ];
    const res = computeGenreDna(entries);
    expect(res.horror).toBeGreaterThan(15);
    const sum = res.action + res.drama + res.comedy + res.horror + res.thriller + res.mystery;
    expect(sum).toBe(100);
  });
});

describe("Taste Score Engine", () => {
  it("computeDiversity returns 0 for empty list and baseline for 1 film", () => {
    expect(computeDiversity([])).toBe(0);
    expect(computeDiversity([{ genres: "Drama", director: "Nolan", country: "USA", year: "2020" }])).toBe(30);
  });

  it("computeDiversity scales sensibly with entropy and distinct directors", () => {
    const diverseList = [
      { genres: "Drama", director: "Director A", country: "France", year: "1960" },
      { genres: "Horror", director: "Director B", country: "Japan", year: "1980" },
      { genres: "Sci-Fi", director: "Director C", country: "UK", year: "2000" },
      { genres: "Comedy", director: "Director D", country: "USA", year: "2010" },
      { genres: "Thriller", director: "Director E", country: "Korea", year: "2020" },
    ];
    const score = computeDiversity(diverseList);
    expect(score).toBeGreaterThan(60);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("computeRange returns 0 for 0 or 1 film", () => {
    expect(computeRange([])).toBe(0);
    expect(computeRange([{ country: "France", year: "1960" }])).toBe(0);
  });

  it("computeRange rewards balanced cross-era, cross-border cinema over volume", () => {
    const curatedSmall = [
      { country: "France", year: "1960" },
      { country: "Japan", year: "1975" },
      { country: "Iran", year: "1990" },
      { country: "Korea", year: "2005" },
      { country: "USA", year: "2018" },
      { country: "Italy", year: "1982" },
    ];
    // 165 mostly recent US films with only a few outliers should NOT beat a diverse 6-film list
    const homogenousLarge = [
      ...Array.from({ length: 160 }, () => ({ country: "United States", year: "2018" })),
      { country: "France", year: "1960" },
      { country: "Japan", year: "1975" },
      { country: "Korea", year: "2005" },
      { country: "Italy", year: "1982" },
      { country: "Iran", year: "1990" },
    ];
    expect(computeRange(curatedSmall)).toBeGreaterThan(85);
    expect(computeRange(homogenousLarge)).toBeLessThan(20);
    expect(computeRange(curatedSmall)).toBeGreaterThan(computeRange(homogenousLarge));
  });

  it("computeDiversity scales fairly for large libraries revisiting favorite directors", () => {
    const films = [
      ...Array.from({ length: 30 }, (_, i) => ({
        genres: ["Drama", "Thriller", "Comedy", "Horror", "Sci-Fi"][i % 5],
        director: `Director ${i % 15}`,
      })),
    ];
    expect(computeDiversity(films)).toBeGreaterThan(70);
  });

  it("isTasteBreakdownCurrent detects legacy v1 cached payloads", () => {
    expect(isTasteBreakdownCurrent({ diversity: 80, obscurity: 70, consistency: 90 })).toBe(false);
    expect(
      isTasteBreakdownCurrent({
        diversity: 80,
        obscurity: 70,
        range: 85,
        consistency: 85,
        version: TASTE_SCORE_VERSION,
      }),
    ).toBe(true);
  });

  it("parseBoxOffice extracts correct numeric values", () => {
    expect(parseBoxOffice("$162,517,900")).toBe(162517900);
    expect(parseBoxOffice(null)).toBe(0);
    expect(parseBoxOffice("N/A")).toBe(0);
  });

  it("parseAwardsCount scores awards correctly", () => {
    expect(parseAwardsCount("Won 1 Oscar. 71 wins & 268 nominations total")).toBeGreaterThan(50);
    expect(parseAwardsCount(null)).toBe(0);
  });
});
