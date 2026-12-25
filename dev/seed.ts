// Fills the local app with invented viewing history. Start "npm run dev" first.
import { randomUUID } from "node:crypto";

const API = "http://localhost:8787";
const headers = { "x-profile": "one", "x-app-key": process.env.APP_KEY ?? "dev", "content-type": "application/json" };

type Detail = { list: { id: number; aired: boolean }[] };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) throw new Error(`${method} ${path}: ${await response.text()}`);
  return (await response.json()) as T;
}
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** Watches a series in order, a few episodes per sitting. */
async function watch(show: number, from: number, step: number, perDay: number, limit = Infinity) {
  const { list } = await call<Detail>("GET", `/shows/${show}`);
  const episodes = list.filter((episode) => episode.aired).slice(0, limit);
  for (const [index, episode] of episodes.entries()) {
    const day = from - Math.floor(index / perDay) * step;
    if (day < 0) return;
    await call("POST", `/shows/${show}/watches`, { episode: episode.id, date: daysAgo(day), batch: randomUUID() });
  }
}

for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 10]) await call("POST", "/shows", { id });
await call("POST", "/shows/7/watches", { date: "aired", batch: randomUUID() });
await call("POST", "/shows/5/watches", { date: null, batch: randomUUID() });
await watch(5, 200, 2, 2);
await watch(1, 340, 3, 2);
await watch(3, 260, 2, 3, 90);
await watch(2, 70, 4, 1, 14);
await watch(4, 60, 9, 1, 5);
await watch(1, 24, 2, 1);
await call("PATCH", "/shows/1", { favorite: true });
console.log("Seeded");
