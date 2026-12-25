// Reads series and episodes from TVmaze (https://www.tvmaze.com/api, CC BY-SA).

type Image = { medium?: string; original?: string } | null;

type RawEpisode = {
  id: number;
  season: number;
  number: number | null;
  name: string | null;
  airdate: string | null;
  runtime: number | null;
  image: Image;
  summary: string | null;
};

type RawShow = {
  id: number;
  name: string;
  status: string | null;
  premiered: string | null;
  ended: string | null;
  language: string | null;
  genres: string[] | null;
  averageRuntime: number | null;
  runtime: number | null;
  url: string | null;
  summary: string | null;
  image: Image;
  network: { name: string } | null;
  webChannel: { name: string } | null;
  _embedded?: { episodes?: RawEpisode[] };
};

export type ShowRecord = ReturnType<typeof toRecord>;

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** TVmaze summaries are HTML. The app only ever shows plain text. */
export function plainText(html: string | null, max = 2000): string | null {
  if (!html) return null;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|(\w+));/g, (whole, code: string | undefined, name: string | undefined) => {
      if (code) return Number(code) > 0 && Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : "";
      return NAMED_ENTITIES[name ?? ""] ?? whole;
    })
    .replace(/\s+/g, " ")
    .replace(/ ([.,!?;:])/g, "$1")
    .trim();
  // Cutting can split an emoji in half, which Postgres refuses.
  return text ? text.slice(0, max).toWellFormed().replaceAll("\0", "") : null;
}

const httpsUrl = (url: string | null | undefined) =>
  url && /^https?:\/\//.test(url) ? url.replace(/^http:(?!\/\/localhost)/, "https:") : null;
const isoDate = (date: string | null) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null);
const minutes = (value: number | null) => (value && value > 0 && value <= 1000 ? Math.round(value) : null);

function toRecord(show: RawShow) {
  return {
    id: show.id,
    name: show.name,
    status: show.status ?? "Unknown",
    premiered: isoDate(show.premiered),
    ended: isoDate(show.ended),
    network: show.network?.name ?? show.webChannel?.name ?? null,
    language: show.language,
    genres: show.genres ?? [],
    poster: httpsUrl(show.image?.medium),
    poster_large: httpsUrl(show.image?.original),
    summary: plainText(show.summary),
    average_runtime: minutes(show.averageRuntime ?? show.runtime),
    tvmaze_url: httpsUrl(show.url),
    episodes: (show._embedded?.episodes ?? [])
      .filter((episode) => episode.number !== null)
      .map((episode) => ({
        id: episode.id,
        season: episode.season,
        number: episode.number,
        name: episode.name || `Episode ${episode.number}`,
        airdate: isoDate(episode.airdate),
        runtime: minutes(episode.runtime),
        image: httpsUrl(episode.image?.medium),
        summary: plainText(episode.summary, 1000),
      })),
  };
}

/** Returns null when TVmaze has no such series. */
export async function fetchShow(id: number): Promise<ShowRecord | null> {
  const base = process.env.TVMAZE_URL ?? "https://api.tvmaze.com";
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${base}/shows/${id}?embed=episodes`, { signal: AbortSignal.timeout(10_000) });
    if (response.ok) return toRecord((await response.json()) as RawShow);
    if (response.status === 404) return null;
    // 429 means too many calls in 10 seconds. Wait and try again, at most twice.
    if (response.status !== 429 || attempt === 3) throw new Error(`TVmaze HTTP ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
  }
}
