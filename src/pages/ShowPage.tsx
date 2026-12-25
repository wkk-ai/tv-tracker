import { ArrowLeft, Check, Pencil, Play, Repeat, Star } from "lucide-react";
import { useState, type FormEvent } from "react";
import { groupSeasons, SeasonBlock } from "../components/SeasonList.tsx";
import { useWatch } from "../components/Watch.tsx";
import { Artwork, Dialog, Loading, Problem } from "../components/ui.tsx";
import { WatchDialog } from "../components/WatchDialog.tsx";
import { api } from "../lib/api.ts";
import { useShow } from "../lib/data.ts";
import { count, duration, episodeCode, longDate } from "../lib/format.ts";
import { STATUS_LABEL, statusOf } from "../lib/status.ts";
import type { Episode, Scope, ShowDetail } from "../lib/types.ts";

type Open =
  | { kind: "mark"; scope: Scope; title: string; firstTime: boolean }
  | { kind: "unmark"; scope: Scope; title: string }
  | { kind: "length" }
  | { kind: "remove" }
  | null;

function years(show: ShowDetail) {
  if (!show.premiered) return null;
  const start = show.premiered.slice(0, 4);
  if (show.status !== "Ended") return `since ${start}`;
  const end = show.ended?.slice(0, 4);
  return end && end !== start ? `${start} to ${end}` : start;
}

function LengthDialog({ show, onClose, onSave }: { show: ShowDetail; onClose: () => void; onSave: (minutes: number | null) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("minutes") ?? "").trim();
    onSave(value ? Number(value) : null);
  }
  return (
    <Dialog title="Episode length" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">
          Wrong length? Type the real minutes, without ad breaks. Leave empty for the default.
        </p>
        <label className="date-field">
          Minutes per episode
          <input
            type="number"
            name="minutes"
            inputMode="numeric"
            min={1}
            max={600}
            autoComplete="off"
            defaultValue={show.minutes_override ?? ""}
            placeholder={show.average_runtime ? `${show.average_runtime}…` : "45…"}
          />
        </label>
        <div className="dialog-actions">
          <button type="submit" className="button primary">
            Save length
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function ShowPage({ id }: { id: number }) {
  const { data: show, error, mutate } = useShow(id);
  const { isBusy, mark, unmark, change } = useWatch();
  const [open, setOpen] = useState<Open>(null);
  const [toggled, setToggled] = useState<Record<number, boolean>>({});

  if (error && (!show || error.status === 404)) return <Problem error={error} onRetry={() => void mutate()} />;
  if (!show) return <Loading />;

  const status = statusOf(show);
  const seasons = groupSeasons(show.list);
  const currentSeason = show.next?.season ?? seasons[0]?.number;
  const complete = show.aired > 0 && show.watched === show.aired;
  const busy = isBusy(id);
  const lengthMissing = show.aired > 0 && show.average_runtime === null && show.minutes_override === null;
  // With unseen episodes, "2×" only holds up to a point. Say which.
  const gap = show.list.findIndex((episode) => episode.aired && episode.times === 0);
  const seenTo = gap > 0 ? show.list[gap - 1] : undefined;
  const close = () => setOpen(null);
  // Marking the last episode of a season must not fold it away under the finger.
  const keepOpen = (episode: Episode) => setToggled((current) => ({ ...current, [episode.season]: true }));
  const facts = [show.network, years(show), show.genres.join(", ")].filter(Boolean);

  return (
    <article className="show">
      <a className="back" href="#/library">
        <ArrowLeft size={18} aria-hidden="true" /> Library
      </a>
      <div className="show-head">
        <Artwork src={show.poster} large={show.poster_large} kind="poster" eager />
        <div className="show-text">
          <div className="show-title">
            <h1>{show.name}</h1>
            <button
              type="button"
              className="icon-button tip-left"
              aria-pressed={show.favorite}
              aria-label="Favourite"
              data-tip={show.favorite ? "Remove favourite" : "Favourite"}
              onClick={() => change(id, () => api.update(id, { favorite: !show.favorite }), show.favorite ? "Removed from favourites" : "Added to favourites")}
            >
              <Star size={22} fill={show.favorite ? "currentColor" : "none"} aria-hidden="true" />
            </button>
          </div>
          <p className="muted">{[STATUS_LABEL[status], ...facts].join(", ")}</p>
          <dl className="show-stats">
            <div>
              <dt>Times watched</dt>
              <dd className={show.rounds > 1 ? "again" : undefined}>
                {show.rounds}×{seenTo && show.rounds > 0 && <small> up to {episodeCode(seenTo)}</small>}
              </dd>
            </div>
            <div>
              <dt>Time spent</dt>
              <dd>{duration(show.minutes)}</dd>
            </div>
            <div>
              <dt>{show.due === 0 ? "Rewatching" : "Time left"}</dt>
              <dd>{show.due === 0 ? duration(show.rewatch_minutes) : lengthMissing ? "Unknown" : duration(show.minutes_left)}</dd>
            </div>
            <div>
              <dt>Episodes</dt>
              <dd>
                {show.watched} of {show.aired}
              </dd>
            </div>
          </dl>
          <div className="show-actions">
            {show.next && (
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => mark(id, { episode: show.next!.id }, episodeCode(show.next!))}
              >
                <Check size={18} aria-hidden="true" /> Mark {episodeCode(show.next)} watched
              </button>
            )}
            {show.aired > 0 && (
              <button
                type="button"
                className={complete && !show.next ? "button primary" : "button"}
                disabled={busy}
                onClick={() =>
                  setOpen({
                    kind: "mark",
                    scope: {},
                    title: show.name,
                    firstTime: !complete,
                  })
                }
              >
                <Repeat size={18} aria-hidden="true" /> {!complete ? "Mark all watched" : show.rewatching ? "Finish rewatch" : "Mark all again"}
              </button>
            )}
            {complete && !show.rewatching && !show.next && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => change(id, () => api.update(id, { rewatching: true }), "In Watch next again, from the first episode")}
              >
                <Play size={18} aria-hidden="true" /> Start rewatch
              </button>
            )}
            {show.rewatching && (
              <button type="button" className="button" disabled={busy} onClick={() => change(id, () => api.update(id, { rewatching: false }), "Rewatch stopped")}>
                Stop rewatch
              </button>
            )}
          </div>
          {lengthMissing && (
            <div className="notice">
              Episode length is missing, so time is not counted.
              <button type="button" className="button" onClick={() => setOpen({ kind: "length" })}>
                Set length
              </button>
            </div>
          )}
          {show.coming?.airdate && (
            <p className="muted">
              Next out {longDate(show.coming.airdate)}, {episodeCode(show.coming)}
            </p>
          )}
          {show.summary && (
            <details className="about">
              <summary>About the series</summary>
              <p>{show.summary}</p>
              {show.tvmaze_url && <a href={show.tvmaze_url}>See it on TVmaze</a>}
            </details>
          )}
        </div>
      </div>

      <div className="seasons-head">
        <h2>Episodes</h2>
        <ul className="legend" aria-label="Colours">
          <li className="once">Seen once</li>
          <li className="again">Seen again</li>
          <li className="none">Not seen</li>
        </ul>
      </div>
      {seasons.length === 0 && <p className="empty">TVmaze has no episodes for this series yet.</p>}
      {seasons.map((season) => (
        <SeasonBlock
          key={season.number}
          season={season}
          rewatching={show.rewatching}
          busy={busy}
          isBusy={(episode) => isBusy(id, episode)}
          open={toggled[season.number] ?? season.number === currentSeason}
          onToggle={() =>
            setToggled({ ...toggled, [season.number]: !(toggled[season.number] ?? season.number === currentSeason) })
          }
          onMark={(episode) => {
            keepOpen(episode);
            mark(id, { episode: episode.id }, episodeCode(episode));
          }}
          onUnmark={(episode) => {
            keepOpen(episode);
            unmark(id, { episode: episode.id });
          }}
          onMarkSeason={() =>
            setOpen({
              kind: "mark",
              scope: { season: season.number },
              title: `Season ${season.number}`,
              firstTime: season.rounds === 0,
            })
          }
          onUnmarkSeason={() =>
            setOpen({ kind: "unmark", scope: { season: season.number }, title: `season ${season.number}` })
          }
        />
      ))}

      <div className="show-manage">
        <button type="button" className="button" onClick={() => setOpen({ kind: "length" })}>
          <Pencil size={18} aria-hidden="true" /> Episode length
        </button>
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() =>
            change(id, () => api.update(id, { stopped: !show.stopped }), show.stopped ? "Back in your list" : "Moved to Stopped")
          }
        >
          {show.stopped ? "Resume watching" : "Stop watching"}
        </button>
        <button type="button" className="button danger" onClick={() => setOpen({ kind: "remove" })}>
          Remove series
        </button>
      </div>

      {open?.kind === "mark" && (
        <WatchDialog
          title={open.title}
          confirm={open.firstTime ? "Mark as watched" : "Count it again"}
          firstTime={open.firstTime}
          initial={open.firstTime ? "aired" : "today"}
          onClose={close}
          onConfirm={(date) => {
            close();
            mark(id, open.scope, open.title, date);
          }}
        />
      )}
      {open?.kind === "unmark" && (
        <Dialog title={`Undo the last marking of ${open.title}?`} onClose={close}>
          <p className="muted">Takes back what you marked last here, and its time. This cannot be undone.</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button danger"
              onClick={() => {
                close();
                unmark(id, open.scope);
              }}
            >
              Undo marking
            </button>
          </div>
        </Dialog>
      )}
      {open?.kind === "length" && (
        <LengthDialog
          show={show}
          onClose={close}
          onSave={(minutes) => {
            close();
            change(id, () => api.update(id, { minutes_override: minutes }), "Length saved");
          }}
        />
      )}
      {open?.kind === "remove" && (
        <Dialog title={`Remove ${show.name}?`} onClose={close}>
          <p className="muted">
            {show.viewings > 0
              ? `Its ${count(show.viewings, "viewing")} and ${duration(show.minutes)} are deleted too. This cannot be undone.`
              : "It will leave your library."}
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => {
                close();
                window.location.hash = "/library";
                change(id, () => api.remove(id), `${show.name} removed`);
              }}
            >
              Remove series
            </button>
          </div>
        </Dialog>
      )}
    </article>
  );
}
