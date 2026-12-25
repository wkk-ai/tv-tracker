import { API_URL as LIVE_API } from "./config.ts";
import { localDay } from "./format.ts";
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
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}${path.includes("?") ? "&" : "?"}today=${localDay()}`, {
      method,
      headers: { "x-app-key": key ?? "", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw offline();
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.ok && data !== null) return data;
  if (response.status === 401) window.dispatchEvent(new Event("rerun-locked"));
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

export type SearchResult = {
  id: number;
  name: string;
  premiered: string | null;
  network: string | null;
  genres: string[];
  poster: string | null;
};

type RawResult = {
  show: {
    id: number;
    name: string;
    premiered: string | null;
    genres: string[] | null;
    network: { name: string } | null;
    webChannel: { name: string } | null;
    image: { medium?: string } | null;
  };
};

/** Search goes straight to TVmaze, which allows it from the browser. */
export async function searchShows(query: string): Promise<SearchResult[]> {
  const response = await fetch(`${TVMAZE_URL}/search/shows?q=${encodeURIComponent(query)}`).catch(() => {
    throw offline();
  });
  if (response.status === 429) throw new ApiError("Too many searches. Wait a few seconds.", 429);
  if (!response.ok) throw new ApiError("TVmaze did not answer. Try again.", response.status);
  return ((await response.json()) as RawResult[]).map(({ show }) => ({
    id: show.id,
    name: show.name,
    premiered: show.premiered,
    network: show.network?.name ?? show.webChannel?.name ?? null,
    genres: show.genres ?? [],
    poster: show.image?.medium?.replace(/^http:(?!\/\/localhost)/, "https:") ?? null,
  }));
}
