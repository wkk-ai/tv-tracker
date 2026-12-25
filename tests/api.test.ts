import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import handler from "../api/index.ts";
import { plainText } from "../api/tvmaze.ts";
import { startFakeTvmaze } from "../dev/fake-tvmaze.ts";
import { startSqlServer } from "../dev/sql-server.ts";

const KEY = "test-password";
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

let sql: Awaited<ReturnType<typeof startSqlServer>>;
let tvmaze: Awaited<ReturnType<typeof startFakeTvmaze>>;

// Responses are checked field by field, so a loose type keeps the tests readable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = { status: number; data: any };

async function call(method: string, path: string, body?: unknown, key: string | null = KEY): Promise<Reply> {
  const response = await handler(
    new Request(`http://api${path}${path.includes("?") ? "&" : "?"}today=${today}`, {
      method,
      headers: key ? { "x-app-key": key } : {},
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, data: await response.json() };
}

const mark = (show: number, options: Record<string, unknown> = {}) =>
  call("POST", `/shows/${show}/watches`, { date: today, batch: randomUUID(), ...options });
const show = async (id: number) => (await call("GET", `/shows/${id}`)).data;

beforeAll(async () => {
  sql = await startSqlServer(process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/tvtracker_test");
  tvmaze = await startFakeTvmaze();
  process.env.SQL_ENDPOINT = sql.url;
  process.env.TVMAZE_URL = tvmaze.url;
  process.env.APP_KEY = KEY;
});
afterAll(async () => {
  await sql.stop();
  await tvmaze.stop();
});
beforeEach(async () => {
  tvmaze.overrides.clear();
  await sql.pool.query("truncate shows cascade");
});

describe("password", () => {
  it("refuses a missing or wrong password", async () => {
    expect((await call("GET", "/library", undefined, null)).status).toBe(401);
    expect((await call("GET", "/library", undefined, "nope")).status).toBe(401);
  });
});

describe("adding series", () => {
  it("saves the series with its episodes", async () => {
    const added = await call("POST", "/shows", { id: 1 });
    expect(added.status).toBe(200);
    expect(added.data).toMatchObject({ name: "Harbour Lights", episodes: 26, aired: 26, watched: 0, rounds: 0 });
    expect(added.data.next).toMatchObject({ season: 1, number: 1 });
    expect((await call("GET", "/library")).data).toHaveLength(1);
  });

  it("handles unknown series and bad ids", async () => {
    expect((await call("POST", "/shows", { id: 999 })).status).toBe(404);
    expect((await call("POST", "/shows", { id: "1; drop table shows" })).status).toBe(400);
    expect((await call("GET", "/shows/12")).status).toBe(404);
  });

  it("copes with a series that has no episodes yet", async () => {
    const { data } = await call("POST", "/shows", { id: 10 });
    expect(data).toMatchObject({ episodes: 0, aired: 0, rounds: 0, next: null });
  });

  it("keeps Will's settings and history when TVmaze changes", async () => {
    await call("POST", "/shows", { id: 5 });
    await call("PATCH", "/shows/5", { favorite: true, minutes_override: 55 });
    await mark(5, { episode: 5001 });
    tvmaze.overrides.set(5, (original) => ({
      ...original,
      name: "Night Ferry (new)",
      _embedded: { episodes: original._embedded.episodes.slice(2) },
    }));
    const { data } = await call("POST", "/shows", { id: 5 });
    // Episode 1 was watched, so it stays. Episode 2 was not, so it goes.
    expect(data).toMatchObject({ name: "Night Ferry (new)", favorite: true, episodes: 5, minutes: 55 });
  });
});

describe("watching and rewatching", () => {
  beforeEach(async () => {
    await call("POST", "/shows", { id: 5 }); // 6 episodes of 62 minutes
  });

  it("counts one episode and moves to the next", async () => {
    await mark(5, { episode: 5001 });
    expect(await show(5)).toMatchObject({ watched: 1, minutes: 62, rounds: 0, next: { number: 2 } });
  });

  it("counts the time of a series watched twice, twice", async () => {
    expect((await mark(5)).data.added).toBe(6);
    expect(await show(5)).toMatchObject({ rounds: 1, minutes: 372, rewatch_minutes: 0, next: null });
    expect((await mark(5)).data.added).toBe(6);
    expect(await show(5)).toMatchObject({ rounds: 2, minutes: 744, rewatch_minutes: 372 });
  });

  it("completes a half-seen series before counting a second round", async () => {
    await mark(5, { episode: 5001 });
    expect((await mark(5)).data.added).toBe(5);
    expect(await show(5)).toMatchObject({ rounds: 1, minutes: 372 });
  });

  it("does not count the same tap twice when the phone retries", async () => {
    const batch = randomUUID();
    await mark(5, { batch });
    expect((await mark(5, { batch })).data.added).toBe(0);
    expect(await show(5)).toMatchObject({ rounds: 1 });
  });

  it("undoes a tap", async () => {
    const batch = randomUUID();
    await mark(5, { episode: 5001 });
    await mark(5, { batch });
    await call("DELETE", `/batches/${batch}`);
    expect(await show(5)).toMatchObject({ watched: 1, minutes: 62 });
  });

  it("takes back only the last round", async () => {
    await mark(5);
    await mark(5);
    await call("DELETE", "/shows/5/watches", {});
    expect(await show(5)).toMatchObject({ rounds: 1, minutes: 372 });
  });

  it("walks through a rewatch episode by episode, then stops", async () => {
    await mark(5);
    const started = await call("PATCH", "/shows/5", { rewatching: true });
    expect(started.data).toMatchObject({ rewatching: true, next: { number: 1 } });
    await mark(5, { episode: 5001 });
    expect(await show(5)).toMatchObject({ rewatching: true, next: { number: 2 } });
    await mark(5);
    expect(await show(5)).toMatchObject({ rewatching: false, rounds: 2, next: null });
  });

  it("uses each episode's own date on request, and refuses future dates", async () => {
    await mark(5, { date: "aired" });
    const { list } = await show(5);
    expect(list[0].last_watched).toBe(list[0].airdate);
    expect((await mark(5, { date: "2999-01-01" })).status).toBe(400);
    expect((await mark(5, { date: "2024-02-31" })).status).toBe(400);
  });

  it("never marks a season's future episodes", async () => {
    await call("POST", "/shows", { id: 4 });
    const before = await show(4);
    expect(before.aired).toBeLessThan(before.episodes);
    expect((await mark(4)).data.added).toBe(before.aired);
    expect(await show(4)).toMatchObject({ rounds: 1, next: null });
  });

  it("ignores an episode that belongs to another series", async () => {
    await call("POST", "/shows", { id: 1 });
    expect((await mark(5, { episode: 1001 })).data.added).toBe(0);
  });

  it("applies a corrected episode length to all viewings", async () => {
    await mark(5);
    await call("PATCH", "/shows/5", { minutes_override: 50 });
    expect((await show(5)).minutes).toBe(300);
    await call("PATCH", "/shows/5", { minutes_override: null });
    expect((await show(5)).minutes).toBe(372);
    expect((await call("PATCH", "/shows/5", { minutes_override: 0 })).status).toBe(400);
  });
});

describe("trends", () => {
  it("adds up, splits rewatches and keeps undated viewings out of the charts", async () => {
    await call("POST", "/shows", { id: 5 });
    await call("POST", "/shows", { id: 3 });
    await mark(5, { date: null }); // 372 minutes, no date
    await mark(5, { date: today }); // 372 minutes, a rewatch
    await mark(3, { episode: 3001, date: daysAgo(1) }); // 22 minutes

    const all = (await call("GET", "/stats?range=all")).data;
    expect(all.totals).toMatchObject({ minutes: 766, rewatch_minutes: 372, viewings: 13, shows: 2, undated_minutes: 372 });
    expect(all.shows[0]).toMatchObject({ name: "Night Ferry", first: 372, rewatch: 372 });
    expect(all.genres.reduce((sum: number, genre: { minutes: number }) => sum + genre.minutes, 0)).toBe(766);

    const month = (await call("GET", "/stats?range=30d")).data;
    expect(month.totals).toMatchObject({ minutes: 394, rewatch_minutes: 372, undated_minutes: 0 });
    expect(month.buckets).toHaveLength(30);
    expect(month.buckets.at(-1)).toMatchObject({ start: today, first: 0, rewatch: 372 });
    expect(month.streak).toEqual({ current: 2, longest: 2 });
    expect(month.biggest_day).toEqual({ day: today, minutes: 372 });
    expect(month.backlog.episodes).toBe(136);
  });

  it("compares with the period before", async () => {
    await call("POST", "/shows", { id: 3 });
    await mark(3, { episode: 3001, date: daysAgo(29) });
    await mark(3, { episode: 3002, date: daysAgo(30) });
    await mark(3, { episode: 3003, date: daysAgo(59) });
    await mark(3, { episode: 3004, date: daysAgo(60) });
    const { data } = await call("GET", "/stats?range=30d");
    expect(data.totals.minutes).toBe(22);
    expect(data.previous_minutes).toBe(44);
  });

  it("works with an empty library", async () => {
    for (const range of ["30d", "12m", "all"]) {
      const { status, data } = await call("GET", `/stats?range=${range}`);
      expect(status).toBe(200);
      expect(data.totals.minutes).toBe(0);
    }
    expect((await call("GET", "/stats?range=year")).status).toBe(400);
  });
});

describe("other routes", () => {
  it("lists coming episodes, exports and removes", async () => {
    await call("POST", "/shows", { id: 4 });
    await mark(4, { episode: 4001 });
    const upcoming = (await call("GET", "/upcoming")).data;
    for (const item of upcoming) expect(item.episode.airdate > today).toBe(true);
    expect((await call("GET", "/export")).data.watches).toHaveLength(1);
    await call("DELETE", "/shows/4");
    expect((await call("GET", "/library")).data).toEqual([]);
  });

  it("refreshes only series that are due", async () => {
    await call("POST", "/shows", { id: 2 });
    expect((await call("POST", "/sync")).data.updated).toBe(0);
    await sql.pool.query("update shows set synced_at = now() - interval '2 days'");
    expect((await call("POST", "/sync")).data.updated).toBe(1);
  });
});

describe("plainText", () => {
  it("strips tags and decodes entities", () => {
    expect(plainText("<p>A &amp; <b>B</b>, it&#39;s</p>")).toBe("A & B, it's");
    expect(plainText("")).toBeNull();
  });
});
