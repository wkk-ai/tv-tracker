import useSWR from "swr";
import { localDay } from "./format.ts";

/** One line of public/catalog.json, most popular first: id, name, first day, rating, poster, genres. */
export type CatalogRow = [
  id: number,
  name: string,
  premiered: string | null,
  rating: number | null,
  poster: string,
  genres: string[],
];

/** What a poster card needs, from the catalog or from a search. */
export type Pick = {
  id: number;
  name: string;
  premiered: string | null;
  rating: number | null;
  poster: string | null;
  genres: string[];
};

export type List = "popular" | "new" | "rated";

const CATALOG_URL = import.meta.env.VITE_CATALOG_URL ?? "./catalog.json";
const POSTERS = "https://static.tvmaze.com/uploads/images/medium_portrait/";

async function loadCatalog(): Promise<Pick[]> {
  const response = await fetch(CATALOG_URL).catch(() => null);
  if (!response?.ok) throw new Error("The list of series did not load. Try again.");
  return ((await response.json()) as CatalogRow[]).map(([id, name, premiered, rating, poster, genres]) => ({
    id,
    name,
    premiered,
    rating,
    poster: poster.startsWith("http") ? poster : POSTERS + poster,
    genres,
  }));
}

/** An array key keeps it out of the refresh that follows every change. */
export const useCatalog = (active = true) =>
  useSWR(active ? ["catalog"] : null, loadCatalog, { revalidateOnFocus: false, revalidateIfStale: false });

/** The catalog arrives most popular first, and each list keeps that order where it can. */
export function choose(catalog: Pick[], list: List, genre: string | null, today = localDay()): Pick[] {
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const picks = catalog.filter(
    (pick) =>
      (!genre || pick.genres.includes(genre)) &&
      (list !== "new" || (pick.premiered !== null && pick.premiered > yearAgo && pick.premiered <= today)) &&
      (list !== "rated" || pick.rating !== null),
  );
  return list === "rated" ? picks.sort((a, b) => b.rating! - a.rating!) : picks;
}

/** Genres with enough series to browse, in alphabetical order. */
export function genresOf(catalog: Pick[]): string[] {
  const totals = new Map<string, number>();
  for (const genre of catalog.flatMap((pick) => pick.genres)) totals.set(genre, (totals.get(genre) ?? 0) + 1);
  return [...totals].filter(([, total]) => total >= 20 || catalog.length < 200).map(([genre]) => genre).sort();
}
