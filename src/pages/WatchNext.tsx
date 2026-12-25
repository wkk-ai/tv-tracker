import { Check } from "lucide-react";
import { useState } from "react";
import { Picks } from "../components/Picks.tsx";
import { useWatch } from "../components/Watch.tsx";
import { Artwork, Loading, Problem, Progress } from "../components/ui.tsx";
import { choose, useCatalog } from "../lib/catalog.ts";
import { useLibrary, useUpcoming } from "../lib/data.ts";
import { count, daysUntil, duration, episodeCode } from "../lib/format.ts";
import { statusOf } from "../lib/status.ts";
import type { Show, Upcoming } from "../lib/types.ts";

function NextCard({ show, busy, onMark }: { show: Show; busy: boolean; onMark: () => void }) {
  const next = show.next!;
  return (
    <li className="next-card">
      <a href={`#/show/${show.id}`} className="next-link">
        <Artwork src={show.poster} kind="poster" />
        <span className="next-text">
          <strong>{show.name}</strong>
          {show.rewatching && <span className="rewatch-label">Rewatch</span>}
          <span className="next-episode">
            <b>{episodeCode(next)}</b> {next.name}
          </span>
          <span className="muted">
            {next.minutes > 0 && `${duration(next.minutes)}, `}
            {count(show.due, "episode")} left
          </span>
          <Progress watched={show.aired - show.due} total={show.aired} rewatch={show.rewatching} />
        </span>
      </a>
      <button
        type="button"
        className="check"
        disabled={busy}
        aria-label={`Mark ${show.name} ${episodeCode(next)} as watched`}
        data-tip="Mark watched"
        onClick={onMark}
      >
        <Check size={22} aria-hidden="true" />
      </button>
    </li>
  );
}

function ComingUp({ items }: { items: Upcoming[] }) {
  return (
    <section>
      <h2>Coming up</h2>
      <ul className="coming">
        {items.map(({ show, episode }) => (
          <li key={episode.id}>
            <a href={`#/show/${show.id}`}>
              <span className="coming-day">{daysUntil(episode.airdate!)}</span>
              <span className="coming-text">
                <strong>{show.name}</strong>
                <span className="muted">
                  {episodeCode(episode)} {episode.name}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** An empty app opens with series to pick from. It stays until Will is done picking. */
function Starter({ added, onDone }: { added: number; onDone: () => void }) {
  const catalog = useCatalog();
  return (
    <>
      <div className="page-head">
        <h1>Pick what you watch</h1>
        {added > 0 && (
          <button type="button" className="button primary" onClick={onDone}>
            Done, {count(added, "series", "series")}
          </button>
        )}
      </div>
      {catalog.error ? (
        <Problem error={catalog.error as Error} onRetry={() => void catalog.mutate()} />
      ) : catalog.data ? (
        <Picks picks={choose(catalog.data, "popular", null).slice(0, 36)} />
      ) : (
        <Loading />
      )}
      <a className="button more" href="#/browse">
        Browse more
      </a>
    </>
  );
}

export function WatchNext() {
  const library = useLibrary();
  const upcoming = useUpcoming();
  const { isBusy, mark } = useWatch();
  const [picking, setPicking] = useState(false);

  if (library.error && !library.data) return <Problem error={library.error} onRetry={() => void library.mutate()} />;
  if (!library.data) return <Loading />;

  if (library.data.length === 0 && !picking) setPicking(true);
  if (picking) return <Starter added={library.data.length} onDone={() => setPicking(false)} />;

  const ready = library.data.filter((show) => show.next && !show.stopped);
  const going = ready
    .filter((show) => statusOf(show) === "watching")
    .sort((a, b) => (b.last_watched ?? "").localeCompare(a.last_watched ?? "") || a.name.localeCompare(b.name));
  const waiting = ready.filter((show) => statusOf(show) === "not-started");
  const minutesLeft = going.reduce((sum, show) => sum + show.minutes_left, 0);
  const coming = upcoming.data ?? [];

  return (
    <>
      <div className="page-head">
        <h1>Watch next</h1>
        {going.length > 0 && (
          <p className="muted">
            {count(going.length, "series", "series")}, {duration(minutesLeft)} left
          </p>
        )}
      </div>
      <div className={coming.length ? "with-side" : undefined}>
        <div>
          {going.length > 0 ? (
            <ul className="next-grid">
              {going.map((show) => (
                <NextCard
                  key={show.id}
                  show={show}
                  busy={isBusy(show.id)}
                  onMark={() => mark(show.id, { episode: show.next!.id }, `${show.name} ${episodeCode(show.next!)}`)}
                />
              ))}
            </ul>
          ) : (
            <div className="empty">
              <p>Nothing half-watched.</p>
              <a className="button" href="#/browse">
                Browse series
              </a>
            </div>
          )}
          {waiting.length > 0 && (
            <section>
              <h2>Not started</h2>
              <ul className="posters small">
                {waiting.map((show) => (
                  <li key={show.id}>
                    <a href={`#/show/${show.id}`}>
                      <Artwork src={show.poster} kind="poster" />
                      <strong>{show.name}</strong>
                      <span className="muted">{show.minutes_left > 0 ? duration(show.minutes_left) : count(show.aired, "episode")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {coming.length > 0 && <ComingUp items={coming.slice(0, 12)} />}
      </div>
    </>
  );
}
