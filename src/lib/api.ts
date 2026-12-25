import { API_URL as LIVE_API } from "./config.ts";
import { localDay } from "./format.ts";
import { currentProfile } from "./profile.ts";
import type { Pick as Series } from "./catalog.ts";
import type { Scope, ShowDetail, WatchDate } from "./types.ts";

const API_URL = import.meta.env.VITE_API_URL ?? LIVE_API;
const TVMAZE_URL = import.meta.env.VITE_TVMAZE_URL ?? "https://api.tvmaze.com";
const KEY_STORAGE = "rerun-key";

let key: string | null = null;
try {
  key = localStorage.getItem(KEY_STORAGE);
} catch {
  // Private browsing can block storage. The password is then asked again next time.
}

export const hasKey = () => key !== null;

export function setKey(value: string | null) {
  key = value;
  try {
    if (value === null) localStorage.removeItem(KEY_STORAGE);
    else localStorage.setItem(KEY_STORAGE, value);
  } catch {
    // See above.
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const offline = () => new ApiError("No connection. Check the internet and try again.", 0);

export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const profile = currentProfile();
  if (!profile && path !== "/profiles") throw new ApiError("Choose a profile first.", 410);
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}${path.includes("?") ? "&" : "?"}today=${localDay()}`, {
      method,
      headers: {
        "x-app-key": key ?? "",
        ...(profile ? { "x-profile": profile.id } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw offline();
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.ok && data !== null) return data;
  if (response.status === 401) window.dispatchEvent(new Event("rerun-locked"));
  if (response.status === 410) window.dispatchEvent(new Event("rerun-no-profile"));
  throw new ApiError(data?.error ?? "The server did not answer. Try again.", response.status);
}

export const api = {
  add: (id: number) => request<unknown>("/shows", "POST", { id }),
  update: (id: number, patch: Partial<Pick<ShowDetail, "favorite" | "stopped" | "rewatching" | "minutes_override">>) =>
    request<unknown>(`/shows/${id}`, "PATCH", patch),
  remove: (id: number) => request<unknown>(`/shows/${id}`, "DELETE"),
  mark: (id: number, scope: Scope, date: WatchDate, batch: string) =>
    request<{ added: number; times: number }>(`/shows/${id}/watches`, "POST", { ...scope, date, batch }),
  unmark: (id: number, scope: Scope) => request<{ removed: number }>(`/shows/${id}/watches`, "DELETE", scope),
  undo: (batch: string) => request<unknown>(`/batches/${batch}`, "DELETE"),
  redate: (batch: string, date: WatchDate) => request<unknown>(`/batches/${batch}`, "PATCH", { date }),
  sync: () => request<{ updated: number; more: boolean }>("/sync", "POST"),
};

type RawResult = {
  show: {
    id: number;
    name: string;
    premiered: string | null;
    genres: string[] | null;
    rating: { average: number | null } | null;
    image: { medium?: string } | null;
  };
};

/** Searches and details come straight from TVmaze, which allows it from the browser. */
async function askTvmaze<T>(path: string): Promise<T> {
  const response = await fetch(`${TVMAZE_URL}${path}`).catch(() => {
    throw offline();
  });
  if (response.status === 429) throw new ApiError("Too many requests. Wait a few seconds.", 429);
  if (!response.ok) throw new ApiError("TVmaze did not answer. Try again.", response.status);
  return (await response.json()) as T;
}

export async function searchShows(query: string): Promise<Series[]> {
  const found = await askTvmaze<RawResult[]>(`/search/shows?q=${encodeURIComponent(query)}`);
  return found.map(({ show }) => ({
    id: show.id,
    name: show.name,
    premiered: show.premiered,
    rating: show.rating?.average ?? null,
    genres: show.genres ?? [],
    poster: show.image?.medium?.replace(/^http:(?!\/\/localhost)/, "https:") ?? null,
  }));
}

type RawPreview = {
  summary: string | null;
  averageRuntime: number | null;
  _embedded?: { episodes: { number: number | null; airdate: string; runtime: number | null }[] };
};

/** What the details of a series not yet in the library show: its story and how much there is to watch. */
export async function previewShow(id: number) {
  const show = await askTvmaze<RawPreview>(`/shows/${id}?embed=episodes`);
  const today = localDay();
  const out = (show._embedded?.episodes ?? []).filter(({ number, airdate }) => number !== null && airdate && airdate <= today);
  return {
    // The browser turns the HTML into plain text, so nothing in it can run.
    summary: new DOMParser().parseFromString(show.summary ?? "", "text/html").body.textContent.trim(),
    episodes: out.length,
    minutes: out.reduce((sum, { runtime }) => sum + (runtime ?? show.averageRuntime ?? 0), 0),
  };
}
