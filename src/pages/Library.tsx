import { Star } from "lucide-react";
import { Artwork, Loading, Problem, Progress } from "../components/ui.tsx";
import { useLibrary } from "../lib/data.ts";
import { count, duration } from "../lib/format.ts";
import { setQuery, useRoute } from "../lib/router.ts";
import { STATUS_LABEL, statusOf, type Status } from "../lib/status.ts";
import type { Show } from "../lib/types.ts";

type Filter = Status | "all" | "favorites";
const FILTERS: Filter[] = ["all", "watching", "caught-up", "finished", "not-started", "stopped", "favorites"];
const filterLabel = (filter: Filter) =>
  filter === "all" ? "All" : filter === "favorites" ? "Favourites" : STATUS_LABEL[filter];

const matches = (show: Show, filter: Filter) =>
  filter === "all" || (filter === "favorites" ? show.favorite : statusOf(show) === filter);

const SORTS: Record<string, { label: string; compare: (a: Show, b: Show) => number }> = {
  recent: { label: "Last watched", compare: (a, b) => (b.last_watched ?? "").localeCompare(a.last_watched ?? "") },
  time: { label: "Most time", compare: (a, b) => b.minutes - a.minutes },
  rewatched: { label: "Most rewatched", compare: (a, b) => b.rewatch_minutes - a.rewatch_minutes },
  added: { label: "Newest added", compare: (a, b) => b.added_at.localeCompare(a.added_at) },
  name: { label: "Name", compare: () => 0 },
};

function ShowCard({ show, eager }: { show: Show; eager: boolean }) {
  return (
    <li>
      <a href={`#/show/${show.id}`}>
        <span className="poster-wrap">
          <Artwork src={show.poster} kind="poster" eager={eager} />
          {show.rounds > 1 && (
            <span className="times-badge">
              <span aria-hidden="true">{show.rounds}×</span>
              <span className="sr-only">Watched {show.rounds} times</span>
            </span>
          )}
          {show.favorite && (
            <span className="star-badge">
              <Star size={14} fill="currentColor" aria-hidden="true" />
              <span className="sr-only">Favourite</span>
            </span>
          )}
        </span>
        <Progress watched={show.watched} total={show.aired} rewatch={show.rounds > 1} />
        <strong>{show.name}</strong>
        <span className="muted">
          {show.aired > 0 ? `${show.watched} of ${show.aired}` : "No episodes yet"}
          {show.minutes > 0 && `, ${duration(show.minutes)}`}
        </span>
      </a>
    </li>
  );
}

export function Library() {
  const { data, error, mutate } = useLibrary();
  const { query } = useRoute();
  const filter = FILTERS.find((name) => name === query.get("show")) ?? "all";
  const asked = query.get("sort") ?? "";
  const sortName = Object.hasOwn(SORTS, asked) ? asked : "recent";
  const sort = SORTS[sortName]!;

  if (error && !data) return <Problem error={error} onRetry={() => void mutate()} />;
  if (!data) return <Loading />;

  const shown = data.filter((show) => matches(show, filter)).sort((a, b) => sort.compare(a, b) || a.name.localeCompare(b.name));

  return (
    <>
      <div className="page-head">
        <h1>Library</h1>
        <p className="muted">{count(data.length, "series", "series")}</p>
      </div>
      {data.length === 0 ? (
        <div className="empty">
          <p>Your library is empty.</p>
          <a className="button primary" href="#/browse">
            Browse series
          </a>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="chips" role="group" aria-label="Show">
              {FILTERS.map((name) => {
                const total = data.filter((show) => matches(show, name)).length;
                if (total === 0 && name !== filter) return null;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={name === filter}
                    onClick={() => setQuery("show", name === "all" ? null : name)}
                  >
                    {filterLabel(name)} <span>{total}</span>
                  </button>
                );
              })}
            </div>
            <label className="select">
              <span>Sort by</span>
              <select value={sortName} onChange={(event) => setQuery("sort", event.target.value)}>
                {Object.entries(SORTS).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {shown.length === 0 && <p className="empty">Nothing here yet.</p>}
          <ul className="posters">
            {shown.map((show, index) => (
              <ShowCard key={show.id} show={show} eager={index < 12} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
