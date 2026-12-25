// Collects the popular series of TVmaze for the Browse page: node dev/catalog.ts [file]
// TVmaze has no "popular" list, but every series carries a weight from 0 to 100 that says how popular it is.
import { writeFile } from "node:fs/promises";
import type { CatalogRow } from "../src/lib/catalog.ts";

const MIN_WEIGHT = 90;
const TYPES = new Set(["Scripted", "Animation", "Documentary", "Reality"]);
const FEWEST = 2000;

type Raw = {
  id: number;
  name: string;
  type: string;
  language: string | null;
  genres: string[];
  premiered: string | null;
  rating: { average: number | null };
  weight: number;
  image: { medium: string } | null;
};

/** TVmaze tags erotica as "Adult", but also The Boys. Only the best-known ones stay. */
const suitable = (show: Raw) => !show.genres.includes("Adult") || (show.weight >= 98 && show.language === "English");

const shows: Raw[] = [];
let nextPage = 0;
let finished = false;

async function readPages() {
  while (!finished) {
    const page = nextPage++;
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(`https://api.tvmaze.com/shows?page=${page}`).catch(() => null);
      if (response?.status === 404) {
        finished = true;
        break;
      }
      if (response?.ok) {
        shows.push(...((await response.json()) as Raw[]));
        break;
      }
      if (attempt === 8) throw new Error(`Page ${page} failed: ${response?.status ?? "no answer"}`);
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  }
}
await Promise.all([readPages(), readPages(), readPages(), readPages()]);

const rows = shows
  .filter((show) => show.weight >= MIN_WEIGHT && show.image && TYPES.has(show.type) && suitable(show))
  .sort((a, b) => b.weight - a.weight || (b.rating.average ?? 0) - (a.rating.average ?? 0) || a.id - b.id)
  .map((show): CatalogRow => [
    show.id,
    show.name,
    show.premiered,
    show.rating.average,
    show.image!.medium.replace(/^https?:\/\/static\.tvmaze\.com\/uploads\/images\/medium_portrait\//, ""),
    show.genres.filter((genre) => genre !== "Adult"),
  ]);
if (rows.length < FEWEST) throw new Error(`Only ${rows.length} series found, keeping the old list`);
await writeFile(process.argv[2] ?? "public/catalog.json", `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`);
console.log(`${rows.length} series saved`);
