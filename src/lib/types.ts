export type EpisodeRef = {
  id: number;
  season: number;
  number: number;
  name: string;
  airdate: string | null;
  minutes: number;
  image: string | null;
};

export type Show = {
  id: number;
  name: string;
  status: string;
  premiered: string | null;
  ended: string | null;
  network: string | null;
  genres: string[];
  poster: string | null;
  added_at: string;
  favorite: boolean;
  stopped: boolean;
  rewatching: boolean;
  episodes: number;
  aired: number;
  watched: number;
  /** How often everything up to the first unseen episode was watched. */
  rounds: number;
  viewings: number;
  minutes: number;
  rewatch_minutes: number;
  /** Episodes to watch: never seen, or due again in a rewatch. */
  due: number;
  minutes_left: number;
  last_watched: string | null;
  next: EpisodeRef | null;
  coming: EpisodeRef | null;
};

export type Episode = EpisodeRef & {
  summary: string | null;
  aired: boolean;
  times: number;
  /** Seen before, but not yet in the current rewatch. */
  due_again: boolean;
  last_watched: string | null;
};

export type ShowDetail = Show & {
  summary: string | null;
  poster_large: string | null;
  tvmaze_url: string | null;
  average_runtime: number | null;
  minutes_override: number | null;
  list: Episode[];
};

export type Upcoming = { show: { id: number; name: string; poster: string | null }; episode: EpisodeRef };

export type Range = "30d" | "12m" | "all";

export type Stats = {
  range: Range;
  bucket: "day" | "month" | "year";
  today: string;
  totals: { minutes: number; rewatch_minutes: number; viewings: number; shows: number; undated_minutes: number };
  previous_minutes: number | null;
  buckets: { start: string; first: number; rewatch: number; viewings: number }[];
  shows: { id: number; name: string; poster: string | null; first: number; rewatch: number; viewings: number }[];
  genres: { name: string; minutes: number }[];
  weekdays: number[];
  calendar: { day: string; minutes: number }[];
  streak: { current: number; longest: number };
  biggest_day: { day: string; minutes: number } | null;
  backlog: { minutes: number; episodes: number };
};

/** A day, "aired" for each episode's own date, or null for "I don't remember". */
export type WatchDate = string | null;

/** What a tap covers: one episode, one season, or the whole series. */
export type Scope = { episode?: number; season?: number };
