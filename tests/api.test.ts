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

async function call(method: string, path: string, body?: unknown, key: string | null = KEY, profile?: string): Promise<Reply> {
  const response = await handler(
    new Request(`http://api${path}${path.includes("?") ? "&" : "?"}today=${today}`, {
      method,
      headers: { ...(key ? { "x-app-key": key } : {}), ...(profile === undefined ? {} : { "x-profile": profile }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, data: await response.json() };
}

const mark = (show: number, options: Record<string, unknown> = {}) =>
  call("POST", `/shows/${show}/watches`, { date: today, batch: randomUUID(), ...options });
const show = async (id: number) => (await call("GET", `/shows/${id}`)).data;

beforeAll(async () => {
  const database = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5432/tvtracker_test";
  sql = await startSqlServer([database, `${database}_2`]);
  process.env.DATABASE_URL = database;
  process.env.PROFILES = JSON.stringify([
    { id: "one", name: "One", database: "tvtracker_test" },
    { id: "two", name: "Two", database: "tvtracker_test_2" },
  ]);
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
  for (const pool of sql.pools) await pool.query("truncate shows cascade");
});

describe("password", () => {
  it("refuses a missing or wrong password", async () => {
    expect((await call("GET", "/library", undefined, null)).status).toBe(401);
    expect((await call("GET", "/library", undefined, "nope")).status).toBe(401);
  });
});

describe("profiles", () => {
  const as = (profile: string) => (method: string, path: string, body?: unknown) => call(method, path, body, KEY, profile);

  it("lists names only, and only with the password", async () => {
    expect((await call("GET", "/profiles", undefined, null)).status).toBe(401);
    expect((await call("GET", "/profiles")).data).toEqual([{ id: "one", name: "One" }, { id: "two", name: "Two" }]);
  });

  it("refuses an unknown profile instead of using someone else's", async () => {
    for (const name of ["three", "", "ONE", "neondb"]) expect((await as(name)("GET", "/library")).status).toBe(410);
  });

  it("keeps old pages, which name no profile, on the first", async () => {
    await call("POST", "/shows", { id: 1 });
    expect((await as("one")("GET", "/library")).data).toHaveLength(1);
    expect((await as("two")("GET", "/library")).data).toHaveLength(0);
  });

  it("shares nothing: series, viewings, settings, trends, undo, removal", async () => {
    const [one, two] = [as("one"), as("two")];
    await Promise.all([one("POST", "/shows", { id: 5 }), two("POST", "/shows", { id: 5 })]);
    const batch = randomUUID();
    await one("POST", "/shows/5/watches", { date: today, batch });
    await one("PATCH", "/shows/5", { favorite: true, minutes_override: 10 });
    expect((await two("GET", "/shows/5")).data).toMatchObject({ viewings: 0, favorite: false, minutes_override: null });
    expect((await two("GET", "/stats?range=all")).data.totals.minutes).toBe(0);
    expect((await two("GET", "/export")).data).not.toEqual((await one("GET", "/export")).data);

    await two("DELETE", `/batches/${batch}`);
    await two("DELETE", "/shows/5/watches", {});
    await two("DELETE", "/shows/5");
    expect((await one("GET", "/shows/5")).data).toMatchObject({ viewings: 6, minutes: 60, favorite: true });
    expect((await two("GET", "/library")).data).toHaveLength(0);
  });

  it("does not mix requests that arrive together", async () => {
    await as("one")("POST", "/shows", { id: 1 });
    await as("two")("POST", "/shows", { id: 2 });
    const answers = await Promise.all(
      Array.from({ length: 40 }, (_, i) => as(i % 2 ? "two" : "one")("GET", "/library").then(({ data }) => data[0].id === (i % 2 ? 2 : 1))),
    );
    expect(answers.every(Boolean)).toBe(true);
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

describe("refreshing from TVmaze", () => {
  it("moves viewings when an episode gets a new id", async () => {
    await call("POST", "/shows", { id: 5 });
    await mark(5);
    await mark(5);
    tvmaze.overrides.set(5, (original) => ({
      ...original,
      _embedded: { episodes: original._embedded.episodes.map((episode, i) => (i === 0 ? { ...episode, id: 5777 } : episode)) },
    }));
    const { data } = await call("POST", "/shows", { id: 5 });
    expect(data).toMatchObject({ episodes: 6, watched: 6, rounds: 2, minutes: 744 });
  });

  it("merges an episode TVmaze listed twice, whichever id stays", async () => {
    const twice = (ids: number[]) =>
      tvmaze.overrides.set(5, (original) => {
        const [first, ...rest] = original._embedded.episodes;
        return { ...original, _embedded: { episodes: [...ids.map((id) => ({ ...first, id })), ...rest] } };
      });
    twice([5001, 5777]);
    await call("POST", "/shows", { id: 5 });
    await mark(5, { episode: 5001 });
    await mark(5, { date: null });
    // The second id was already known when the first one goes.
    twice([5777]);
    expect((await call("POST", "/shows", { id: 5 })).data).toMatchObject({ episodes: 6, watched: 6, viewings: 7 });

    // Both copies were marked together, then a third id replaces them. Nothing is lost.
    twice([5777, 5888]);
    await call("POST", "/shows", { id: 5 });
    await mark(5, { episode: 5888 });
    await mark(5, { date: null });
    const before = (await show(5)).viewings;
    twice([5999]);
    const after = await call("POST", "/shows", { id: 5 });
    expect(after.status).toBe(200);
    expect(after.data.viewings).toBe(before);
  });

  it("is not blocked by series TVmaze no longer has", async () => {
    await call("POST", "/shows", { id: 2 });
    await sql.pools[0]!.query("insert into shows (id, name) select 900 + n, 'Gone' from generate_series(1, 12) n");
    await sql.pools[0]!.query("update shows set synced_at = now() - interval '2 days'");
    await sql.pools[0]!.query("update shows set synced_at = now() - interval '1 day' where id = 2");
    expect((await call("POST", "/sync")).data).toEqual({ updated: 0, more: true });
    expect((await call("POST", "/sync")).data).toEqual({ updated: 1, more: false });
  });

  it("saves summaries with odd characters", async () => {
    tvmaze.overrides.set(5, (original) => ({ ...original, summary: `&#0;&#55296;${"a".repeat(1999)}😀` }));
    expect((await call("POST", "/shows", { id: 5 })).status).toBe(200);
  });
});

describe("watching and rewatching", () => {
  beforeEach(async () => {
    await call("POST", "/shows", { id: 5 }); // 6 episodes of 62 minutes
  });

  it("counts one episode and moves to the next", async () => {
    await mark(5, { episode: 5001 });
    expect(await show(5)).toMatchObject({ watched: 1, minutes: 62, rounds: 1, next: { number: 2 } });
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

  it("takes back what was marked last, not older viewings", async () => {
    await mark(5, { episode: 5001, date: "2025-01-05" });
    await mark(5); // Fills the other five.
    expect((await call("DELETE", "/shows/5/watches", { season: 1 })).data.removed).toBe(5);
    const { list, watched } = await show(5);
    expect(watched).toBe(1);
    expect(list[0].last_watched).toBe("2025-01-05");
  });

  it("removes the undated viewing when that one was marked last", async () => {
    await mark(5, { episode: 5001, date: daysAgo(3) });
    await mark(5, { episode: 5001, date: null });
    await call("DELETE", "/shows/5/watches", { episode: 5001 });
    expect((await show(5)).list[0]).toMatchObject({ times: 1, last_watched: daysAgo(3) });
  });

  it("walks through a rewatch episode by episode, then stops", async () => {
    await mark(5);
    const started = await call("PATCH", "/shows/5", { rewatching: true });
    expect(started.data).toMatchObject({ rewatching: true, due: 6, minutes_left: 372, next: { number: 1 } });
    await mark(5, { episode: 5001 });
    expect(await show(5)).toMatchObject({ rewatching: true, due: 5, next: { number: 2 } });
    expect((await show(5)).list.map((episode: { due_again: boolean }) => episode.due_again)).toEqual([false, true, true, true, true, true]);
    const batch = randomUUID();
    expect((await mark(5, { batch })).data.added).toBe(5); // Finishes this rewatch only.
    expect(await show(5)).toMatchObject({ rewatching: false, rounds: 2, next: null });
    await call("DELETE", `/batches/${batch}`); // Undo brings the rewatch back.
    expect(await show(5)).toMatchObject({ rewatching: true, next: { number: 2 } });
    await call("PATCH", "/shows/5", { rewatching: false });
    expect(await show(5)).toMatchObject({ rewatching: false, next: null });
  });

  it("starts a rewatch at the first episode even with uneven counts, and asks for new episodes once", async () => {
    await mark(5);
    await mark(5, { episode: 5001 });
    await call("PATCH", "/shows/5", { rewatching: true });
    expect((await show(5)).next.number).toBe(1);
    for (const number of [1, 2, 3, 4, 5, 6]) await mark(5, { episode: 5000 + number });
    tvmaze.overrides.set(5, (original) => ({
      ...original,
      _embedded: { episodes: [...original._embedded.episodes, { ...original._embedded.episodes[0]!, id: 5099, number: 7 }] },
    }));
    await call("POST", "/shows", { id: 5 });
    expect(await show(5)).toMatchObject({ rewatching: false, next: { number: 7 }, rounds: 2 });
    await mark(5, { episode: 5099 });
    expect((await show(5)).next).toBeNull();
  });

  it("says so when the series is gone", async () => {
    await call("DELETE", "/shows/5");
    expect((await mark(5)).status).toBe(404);
    expect((await call("DELETE", "/shows/5/watches", { season: 1 })).status).toBe(404);
    expect((await call("DELETE", "/shows/5")).status).toBe(200);
  });

  it("counts an undated episode as out when a later one is", async () => {
    tvmaze.overrides.set(2, (original) => ({
      ...original,
      _embedded: { episodes: original._embedded.episodes.map((episode, i) => (i === 1 ? { ...episode, airdate: "" } : episode)) },
    }));
    const { data } = await call("POST", "/shows", { id: 2 });
    expect((await show(2)).list[1]).toMatchObject({ airdate: null, aired: true });
    expect(data.aired).toBe(30);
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
    expect((await call("GET", "/stats?range=constructor")).status).toBe(400);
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
    await sql.pools[0]!.query("update shows set synced_at = now() - interval '2 days'");
    expect((await call("POST", "/sync")).data.updated).toBe(1);
  });
});

describe("plainText", () => {
  it("strips tags and decodes entities", () => {
    expect(plainText("<p>A &amp; <b>B</b>, it&#39;s</p>")).toBe("A & B, it's");
    expect(plainText("")).toBeNull();
  });
});
