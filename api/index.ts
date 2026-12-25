// TV tracker API. Runs as a Neon Function next to the Neon database.
// DATABASE_URL is injected by Neon. APP_KEY is the app password and PROFILES says who uses the app, both set at deploy time.
import { createHash, timingSafeEqual } from "node:crypto";
import { queryJson } from "./db.ts";
import { asProfile, profiles, type Profile } from "./profiles.ts";
import * as sql from "./queries.ts";
import { fetchShow } from "./tvmaze.ts";

const ALLOWED_ORIGINS = ["https://wkk-ai.github.io", "http://localhost:5173"];
const SYNC_LIMIT = 10;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------- Input checks ----------

type Input = Record<string, unknown>;

async function readBody(request: Request): Promise<Input> {
  const text = await request.text();
  if (text.length > 10_000) throw new HttpError(413, "Request too large");
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Input;
  } catch {
    // Falls through to the error below.
  }
  throw new HttpError(400, "Expected a JSON object");
}

function positiveInt(value: unknown, name: string): number {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 0 || number > 2_147_483_647) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return number;
}

const optionalInt = (value: unknown, name: string) =>
  value === null || value === undefined ? null : positiveInt(value, name);

function uuid(value: unknown): string {
  if (typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) return value;
  throw new HttpError(400, "Invalid batch");
}

function realDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

const DAY = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The device's own date, because midnight differs by time zone. Never more than a day off the server's. */
function todayFrom(url: URL): string {
  const given = url.searchParams.get("today");
  if (realDate(given) && Math.abs(Date.parse(given) - Date.parse(isoDay(Date.now()))) <= DAY) return given;
  return isoDay(Date.now());
}

/** A day, "aired" for each episode's own date, or null for "I don't remember". */
function watchDate(value: unknown, today: string): string | null {
  if (value === null || value === "aired") return value;
  if (realDate(value) && value >= "1930-01-01" && value <= today) return value;
  throw new HttpError(400, "Pick a date that is not in the future");
}

// ---------- Password ----------

function passwordOk(given: string | null): boolean {
  const expected = process.env.APP_KEY ?? "";
  if (!expected || !given) return false;
  const digest = (value: string) => createHash("sha256").update(value.trim()).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

// ---------- Profile ----------

/** Pages from before profiles existed do not name one. They belong to the first. */
function profileFrom(request: Request): Profile {
  const list = profiles();
  const asked = request.headers.get("x-profile");
  const found = asked === null ? list[0] : list.find(({ id }) => id === asked);
  if (!found) throw new HttpError(410, "This profile does not exist");
  return found;
}

// ---------- Actions ----------

async function card(id: number, today: string) {
  const [found] = await queryJson<unknown[]>(sql.LIBRARY, [today, id]);
  if (!found) throw new HttpError(404, "Series not in your library");
  return found;
}

async function saveFromTvmaze(id: number, onlyRefresh: boolean): Promise<boolean> {
  const show = await fetchShow(id);
  if (!show) return false;
  await queryJson(sql.SAVE_SHOW, [JSON.stringify(show), onlyRefresh]);
  return true;
}

async function sync() {
  const claimed = await queryJson<number[]>(sql.CLAIM_STALE, [SYNC_LIMIT]);
  const results = await Promise.allSettled(claimed.map((id) => saveFromTvmaze(id, true)));
  const failed = claimed.filter((_, index) => results[index]!.status === "rejected");
  if (failed.length > 0) await queryJson(sql.RETRY_SYNC, [JSON.stringify(failed)]);
  return {
    updated: results.filter((result) => result.status === "fulfilled" && result.value).length,
    more: claimed.length === SYNC_LIMIT,
  };
}

/** Saying "done" about a series that is gone would hide a lost viewing. */
function mustExist<T extends { known: boolean }>(result: T): T {
  if (!result.known) throw new HttpError(404, "Series not in your library");
  return result;
}

function settingsPatch(body: Input): Input {
  const patch: Input = {};
  for (const name of ["favorite", "stopped", "rewatching"]) {
    if (!(name in body)) continue;
    if (typeof body[name] !== "boolean") throw new HttpError(400, `Invalid ${name}`);
    patch[name] = body[name];
  }
  if ("minutes_override" in body) {
    const minutes = optionalInt(body.minutes_override, "episode length");
    if (minutes !== null && (minutes < 1 || minutes > 600)) throw new HttpError(400, "Length must be 1 to 600 minutes");
    patch.minutes_override = minutes;
  }
  return patch;
}

const RANGES: Record<string, { days: number | null; bucket: "day" | "month" | "year" }> = {
  "30d": { days: 30, bucket: "day" },
  "12m": { days: null, bucket: "month" },
  all: { days: null, bucket: "year" },
};

async function stats(range: string, today: string) {
  const choice = Object.hasOwn(RANGES, range) ? RANGES[range] : undefined;
  if (!choice) throw new HttpError(400, "Unknown period");
  let from: string | null = null;
  if (range === "30d") from = isoDay(Date.parse(today) - 29 * DAY);
  if (range === "12m") {
    const month = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    month.setUTCMonth(month.getUTCMonth() - 11);
    from = isoDay(month.getTime());
  }
  const data = await queryJson<object>(sql.STATS, [today, from, choice.bucket]);
  return { range, bucket: choice.bucket, today, ...data };
}

// ---------- Routes ----------

async function route(request: Request, url: URL): Promise<unknown> {
  const today = todayFrom(url);
  const [root, first, second] = url.pathname.split("/").filter(Boolean);
  const at = `${request.method} /${root ?? ""}`;

  if (at === "GET /library" && !first) return queryJson(sql.LIBRARY, [today, null]);
  if (at === "GET /upcoming" && !first) return queryJson(sql.UPCOMING, [today]);
  if (at === "GET /stats" && !first) return stats(url.searchParams.get("range") ?? "12m", today);
  if (at === "GET /export" && !first) return queryJson(sql.EXPORT);
  if (at === "POST /sync" && !first) return sync();

  if (at === "POST /shows" && !first) {
    const id = positiveInt((await readBody(request)).id, "series");
    if (!(await saveFromTvmaze(id, false))) throw new HttpError(404, "TVmaze does not have this series");
    return card(id, today);
  }

  if (root === "shows" && first && !second) {
    const id = positiveInt(first, "series");
    if (request.method === "GET") {
      const [summary, detail] = await Promise.all([card(id, today), queryJson<object>(sql.SHOW_DETAIL, [today, id])]);
      return { ...(summary as object), ...detail };
    }
    if (request.method === "PATCH") {
      await queryJson(sql.UPDATE_SHOW, [id, JSON.stringify(settingsPatch(await readBody(request)))]);
      return card(id, today);
    }
    if (request.method === "DELETE") return (await queryJson(sql.DELETE_SHOW, [id])) ?? { id };
  }

  if (root === "shows" && first && second === "watches") {
    const id = positiveInt(first, "series");
    const body = await readBody(request);
    const season = optionalInt(body.season, "season");
    const episode = optionalInt(body.episode, "episode");
    if (request.method === "POST") {
      const date = watchDate(body.date, today);
      return mustExist(await queryJson(sql.ADD_WATCHES, [today, id, season, episode, uuid(body.batch), date]));
    }
    if (request.method === "DELETE") return mustExist(await queryJson(sql.REMOVE_WATCHES, [id, season, episode]));
  }

  if (root === "batches" && first && !second) {
    const batch = uuid(first);
    if (request.method === "DELETE") return queryJson(sql.UNDO_BATCH, [batch]);
    if (request.method === "PATCH") {
      const date = watchDate((await readBody(request)).date, today);
      return queryJson(sql.REDATE_BATCH, [today, batch, date]);
    }
  }

  throw new HttpError(404, "Not found");
}

function headers(origin: string | null): Record<string, string> {
  return {
    "content-type": "application/json",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "Access-Control-Allow-Origin": origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]!,
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE",
    "Access-Control-Allow-Headers": "content-type,x-app-key,x-profile",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export default async function handler(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const reply = (data: unknown, status = 200) =>
    new Response(status === 204 ? null : JSON.stringify(data), { status, headers: headers(origin) });

  if (request.method === "OPTIONS") return reply(null, 204);
  try {
    if (!passwordOk(request.headers.get("x-app-key"))) {
      await new Promise((resolve) => setTimeout(resolve, 400)); // Slows down guessing.
      return reply({ error: "Wrong password" }, 401);
    }
    const url = new URL(request.url);
    // Needs no profile yet: the page asks this to let someone pick one.
    if (request.method === "GET" && url.pathname === "/profiles") {
      return reply(profiles().map(({ id, name }) => ({ id, name })));
    }
    return reply(await asProfile(profileFrom(request), () => route(request, url)));
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: error.message }, error.status);
    console.error(error);
    return reply({ error: "Something failed on the server. Try again." }, 500);
  }
}
