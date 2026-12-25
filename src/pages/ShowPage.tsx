import { ArrowLeft, Check, Pencil, Play, Repeat, Star } from "lucide-react";
import { useState, type FormEvent } from "react";
import { groupSeasons, SeasonBlock } from "../components/SeasonList.tsx";
import { useWatch } from "../components/Watch.tsx";
import { Artwork, Dialog, Loading, Problem } from "../components/ui.tsx";
import { WatchDialog } from "../components/WatchDialog.tsx";
import { api } from "../lib/api.ts";
import { useShow } from "../lib/data.ts";
import { count, duration, episodeCode, weekdayDate } from "../lib/format.ts";
import { STATUS_LABEL, statusOf } from "../lib/status.ts";
import type { Scope, ShowDetail } from "../lib/types.ts";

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
          TVmaze often counts ad breaks. Type the real length to correct the hours, or leave it empty to use TVmaze.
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
  const { busy, mark, unmark, run } = useWatch();
  const [open, setOpen] = useState<Open>(null);
  const [toggled, setToggled] = useState<Record<number, boolean>>({});

  if (error && !show) return <Problem error={error} onRetry={() => void mutate()} />;
  if (!show) return <Loading />;

  const status = statusOf(show);
  const seasons = groupSeasons(show.list);
  const currentSeason = show.next?.season ?? seasons[0]?.number;
  const complete = show.aired > 0 && show.rounds > 0;
  const close = () => setOpen(null);
  const facts = [show.network, years(show), show.genres.join(", ")].filter(Boolean);

  return (
    <article className="show">
      <a className="back" href="#/library">
        <ArrowLeft size={18} aria-hidden="true" /> Library
      </a>
      <div className="show-head">
        <Artwork src={show.poster_large ?? show.poster} kind="poster" eager />
        <div className="show-text">
          <div className="show-title">
            <h1>{show.name}</h1>
            <button
              type="button"
              className="icon-button tip-left"
              aria-pressed={show.favorite}
              aria-label="Favourite"
              data-tip={show.favorite ? "Remove favourite" : "Favourite"}
              onClick={() => void run(() => api.update(id, { favorite: !show.favorite }))}
            >
              <Star size={22} fill={show.favorite ? "currentColor" : "none"} aria-hidden="true" />
            </button>
          </div>
          <p className="muted">{facts.join(", ")}</p>
          <dl className="show-stats">
            <div>
              <dt>Times watched</dt>
              <dd className={show.rounds > 1 ? "again" : undefined}>{show.rounds}×</dd>
            </div>
            <div>
              <dt>Time spent</dt>
              <dd>{duration(show.minutes)}</dd>
            </div>
            <div>
              <dt>{complete ? "Of that, rewatching" : "Time left"}</dt>
              <dd>{duration(complete ? show.rewatch_minutes : show.minutes_left)}</dd>
            </div>
            <div>
              <dt>{STATUS_LABEL[status]}</dt>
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
                onClick={() => void mark(id, { episode: show.next!.id }, episodeCode(show.next!))}
              >
                <Check size={18} aria-hidden="true" /> Watched {episodeCode(show.next)}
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
                <Repeat size={18} aria-hidden="true" /> {complete ? "Watched it all again" : "Watched it all"}
              </button>
            )}
            {complete && !show.rewatching && !show.next && (
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => void run(() => api.update(id, { rewatching: true }), "Back in Watch next from the first episode")}
              >
                <Play size={18} aria-hidden="true" /> Rewatch one by one
              </button>
            )}
            {show.rewatching && (
              <button type="button" className="button" disabled={busy} onClick={() => void run(() => api.update(id, { rewatching: false }), "Rewatch ended")}>
                End rewatch
              </button>
            )}
          </div>
          {show.aired > 0 && show.average_runtime === null && show.minutes_override === null && (
            <div className="notice">
              TVmaze does not know how long the episodes are, so no hours are counted.
              <button type="button" className="button" onClick={() => setOpen({ kind: "length" })}>
                Set length
              </button>
            </div>
          )}
          {show.coming?.airdate && (
            <p className="muted">
              Next out {weekdayDate(show.coming.airdate)}, {episodeCode(show.coming)}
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
          busy={busy}
          open={toggled[season.number] ?? season.number === currentSeason}
          onToggle={() =>
            setToggled({ ...toggled, [season.number]: !(toggled[season.number] ?? season.number === currentSeason) })
          }
          onMark={(episode) => void mark(id, { episode: episode.id }, episodeCode(episode))}
          onUnmark={(episode) => void unmark(id, { episode: episode.id })}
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
            void run(() => api.update(id, { stopped: !show.stopped }), show.stopped ? "Back in your list" : "Moved to Stopped")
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
            void mark(id, open.scope, open.title, date);
          }}
        />
      )}
      {open?.kind === "unmark" && (
        <Dialog title={`Remove the last viewing of ${open.title}?`} onClose={close}>
          <p className="muted">Its time leaves your totals. This cannot be undone.</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button danger"
              onClick={() => {
                close();
                void unmark(id, open.scope);
              }}
            >
              Remove viewing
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
            void run(() => api.update(id, { minutes_override: minutes }), "Length saved");
          }}
        />
      )}
      {open?.kind === "remove" && (
        <Dialog title={`Remove ${show.name}?`} onClose={close}>
          <p className="muted">
            {show.viewings > 0
              ? `Its ${count(show.viewings, "viewing")} and ${duration(show.minutes)} are deleted too. This cannot be undone.`
              : "It leaves your library."}
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={async () => {
                close();
                window.location.hash = "/library";
                await run(() => api.remove(id), `${show.name} removed`);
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
