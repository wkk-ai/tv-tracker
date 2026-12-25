import useSWR, { mutate, type SWRConfiguration } from "swr";
import { request } from "./api.ts";
import { localDay } from "./format.ts";
import type { Range, Show, ShowDetail, Stats, Upcoming } from "./types.ts";

export const swrConfig: SWRConfiguration = {
  fetcher: (path: string) => request(path),
  dedupingInterval: 5_000,
  keepPreviousData: true,
  shouldRetryOnError: (error: { status?: number }) => error.status !== 401 && error.status !== 404,
  errorRetryCount: 3,
};

export const useLibrary = () => useSWR<Show[]>("/library");
export const useUpcoming = () => useSWR<Upcoming[]>("/upcoming");
export const useStats = (range: Range) => useSWR<Stats>(`/stats?range=${range}`);
export const useShow = (id: number) => useSWR<ShowDetail>(`/shows/${id}`, { keepPreviousData: false });

/** Every screen shows numbers that depend on the history, so all of them refresh after a change. Searches do not. */
export const refresh = () => mutate((key) => typeof key === "string");

/** Shows a tap at once. The refresh that follows brings the real numbers. */
export function tickEpisode(showId: number, episodeId: number, change: 1 | -1) {
  void mutate<ShowDetail>(
    `/shows/${showId}`,
    (show) =>
      show && {
        ...show,
        list: show.list.map((episode) =>
          episode.id === episodeId
            ? {
                ...episode,
                times: Math.max(0, episode.times + change),
                last_watched: change === 1 ? localDay() : episode.last_watched,
              }
            : episode,
        ),
      },
    { revalidate: false },
  );
}
