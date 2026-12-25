import { Check, ChevronDown, Minus, Plus, Undo2 } from "lucide-react";
import { count, duration, episodeCode, longDate } from "../lib/format.ts";
import type { Episode } from "../lib/types.ts";
import { Artwork } from "./ui.tsx";

export type Season = { number: number; episodes: Episode[]; aired: number; watched: number; rounds: number };

export function groupSeasons(list: Episode[]): Season[] {
  const seasons = new Map<number, Episode[]>();
  for (const episode of list) {
    const episodes = seasons.get(episode.season);
    if (episodes) episodes.push(episode);
    else seasons.set(episode.season, [episode]);
  }
  return [...seasons].map(([number, episodes]) => {
    const aired = episodes.filter((episode) => episode.aired);
    return {
      number,
      episodes,
      aired: aired.length,
      watched: aired.filter((episode) => episode.times > 0).length,
      rounds: aired.length ? Math.min(...aired.map((episode) => episode.times)) : 0,
    };
  });
}

const cellClass = (episode: Episode) =>
  episode.times > 1 ? "again" : episode.times === 1 ? "once" : episode.aired ? "" : "future";

/** One cell per episode: empty, seen once, seen again. */
function Strip({ episodes }: { episodes: Episode[] }) {
  return (
    <span className={episodes.length > 45 ? "strip dense" : "strip"} aria-hidden="true">
      {episodes.map((episode) => (
        <span key={episode.id} className={cellClass(episode)} />
      ))}
    </span>
  );
}

type RowProps = {
  episode: Episode;
  busy: boolean;
  onMark: (episode: Episode) => void;
  onUnmark: (episode: Episode) => void;
};

function EpisodeRow({ episode, busy, onMark, onUnmark }: RowProps) {
  const code = episodeCode(episode);
  const facts = [
    episode.airdate ? longDate(episode.airdate) : "No date yet",
    episode.minutes > 0 && duration(episode.minutes),
    episode.times > 0 && (episode.last_watched ? `seen ${longDate(episode.last_watched)}` : "seen, no date"),
  ].filter(Boolean);
  return (
    <li className="episode">
      <Artwork src={episode.image} kind="still" />
      <div className="episode-text">
        <strong>
          {episode.number}. {episode.name}
        </strong>
        <span className="muted">{facts.join(", ")}</span>
        {episode.summary && (
          <details>
            <summary>Summary</summary>
            <p>{episode.summary}</p>
          </details>
        )}
      </div>
      {episode.times > 0 ? (
        <div className="stepper" role="group" aria-label={`${code} viewings`}>
          <button type="button" disabled={busy} aria-label={`Remove one viewing of ${code}`} data-tip="Remove one" onClick={() => onUnmark(episode)}>
            <Minus size={18} aria-hidden="true" />
          </button>
          <span className={episode.times > 1 ? "again" : "once"}>{episode.times}×</span>
          <button type="button" disabled={busy} aria-label={`Watched ${code} again`} data-tip="Watched again" onClick={() => onMark(episode)}>
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      ) : episode.aired ? (
        <button type="button" className="check" disabled={busy} aria-label={`Mark ${code} as watched`} data-tip="Mark watched" onClick={() => onMark(episode)}>
          <Check size={22} aria-hidden="true" />
        </button>
      ) : (
        <span className="muted not-out">Not out</span>
      )}
    </li>
  );
}

type SeasonProps = {
  season: Season;
  busy: boolean;
  isBusy: (episodeId: number) => boolean;
  onMark: (episode: Episode) => void;
  onUnmark: (episode: Episode) => void;
  open: boolean;
  onToggle: () => void;
  onMarkSeason: () => void;
  onUnmarkSeason: () => void;
};

export function SeasonBlock({ season, open, busy, isBusy, onToggle, onMark, onUnmark, onMarkSeason, onUnmarkSeason }: SeasonProps) {
  const complete = season.aired > 0 && season.rounds > 0;
  const dueAgain = season.episodes.some((episode) => episode.aired && episode.due_again);
  const panelId = `season-${season.number}`;
  return (
    <section className="season">
      <div className="season-head">
        <h3>
          <button type="button" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            <ChevronDown size={20} aria-hidden="true" />
            Season {season.number}
          </button>
        </h3>
        <Strip episodes={season.episodes} />
        <span className="season-count">
          {season.watched} of {season.aired}
          {season.rounds > 1 && <b> {season.rounds}×</b>}
        </span>
        {season.aired > 0 && (
          <span className="season-actions">
            <button
              type="button"
              className="icon-button tip-left season-undo"
              disabled={busy || season.watched === 0}
              aria-label={`Undo last marking of season ${season.number}`}
              data-tip="Undo last marking"
              onClick={onUnmarkSeason}
            >
              <Undo2 size={18} aria-hidden="true" /> <span aria-hidden="true">Undo last</span>
            </button>
            <button type="button" className="button" disabled={busy} onClick={onMarkSeason}>
              {!complete ? "Mark season" : dueAgain ? "Mark rewatch" : "Mark again"}
            </button>
          </span>
        )}
      </div>
      {open && (
        <ul id={panelId} className="episodes" aria-label={`Season ${season.number}, ${count(season.episodes.length, "episode")}`}>
          {season.episodes.map((episode) => (
            <EpisodeRow key={episode.id} episode={episode} busy={isBusy(episode.id)} onMark={onMark} onUnmark={onUnmark} />
          ))}
        </ul>
      )}
    </section>
  );
}
