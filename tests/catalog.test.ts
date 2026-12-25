import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { choose, genresOf, type CatalogRow, type Pick } from "../src/lib/catalog.ts";

const pick = (id: number, premiered: string | null, rating: number | null, genres: string[] = []): Pick => ({
  id,
  name: `Series ${id}`,
  premiered,
  rating,
  poster: null,
  genres,
});
const ids = (picks: Pick[]) => picks.map(({ id }) => id);

describe("browsing", () => {
  const catalog = [
    pick(1, "2008-01-20", 8, ["Drama"]),
    pick(2, "2026-03-01", 9, ["Comedy"]),
    pick(3, "2027-01-01", null, ["Drama"]),
    pick(4, null, 9.5, ["Drama"]),
  ];

  it("keeps the popular order and filters by genre", () => {
    expect(ids(choose(catalog, "popular", null, "2026-12-25"))).toEqual([1, 2, 3, 4]);
    expect(ids(choose(catalog, "popular", "Drama", "2026-12-25"))).toEqual([1, 3, 4]);
  });

  it("shows as new only what started in the last year", () => {
    expect(ids(choose(catalog, "new", null, "2026-12-25"))).toEqual([2]);
  });

  it("puts the best rated first and does not disturb the catalog", () => {
    expect(ids(choose(catalog, "rated", null, "2026-12-25"))).toEqual([4, 2, 1]);
    expect(ids(catalog)).toEqual([1, 2, 3, 4]);
  });

  it("ships a full list with well-known series near the top", () => {
    const rows = JSON.parse(readFileSync("public/catalog.json", "utf8")) as CatalogRow[];
    expect(rows.length).toBeGreaterThan(2000);
    expect(rows.slice(0, 60).map(([, name]) => name)).toContain("Breaking Bad");
    expect(new Set(rows.map(([id]) => id)).size).toBe(rows.length);
    expect(genresOf(rows.map(([id, name, premiered, rating, poster, genres]) => ({ id, name, premiered, rating, poster, genres })))).toContain("Comedy");
  });
});
