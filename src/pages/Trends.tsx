import type { ReactNode } from "react";
import { GenreBars, ShowBars, TimeChart, TimeLegend, WeekdayBars, YearCalendar } from "../components/charts.tsx";
import { Loading, Problem } from "../components/ui.tsx";
import { useStats } from "../lib/data.ts";
import { count, duration, longDate } from "../lib/format.ts";
import { setQuery, useRoute } from "../lib/router.ts";
import type { Range, Stats } from "../lib/types.ts";

const RANGES: { value: Range; label: string; previous?: string }[] = [
  { value: "30d", label: "30 days", previous: "the 30 days before" },
  { value: "12m", label: "12 months", previous: "the year before" },
  { value: "all", label: "All time" },
];

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

function Panel({ title, side, wide, children }: { title: string; side?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={wide ? "panel wide" : "panel"}>
      <div className="panel-head">
        <h2>{title}</h2>
        {side}
      </div>
      {children}
    </section>
  );
}

/** "12% more than the 30 days before". Silent when there is nothing to compare with. */
function comparison({ totals, previous_minutes: before }: Stats, previous: string | undefined) {
  if (!before || !previous) return null;
  const change = Math.round(((totals.minutes - before) / before) * 100);
  if (change === 0) return `Same as ${previous}`;
  if (change > 200) return `${duration(totals.minutes - before)} more than ${previous}`;
  return `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${previous}`;
}

function Dashboard({ stats }: { stats: Stats }) {
  const { totals } = stats;
  const rewatchShare = totals.minutes ? Math.round((totals.rewatch_minutes / totals.minutes) * 100) : 0;
  const compared = comparison(stats, RANGES.find(({ value }) => value === stats.range)?.previous);
  const dated = totals.minutes > totals.undated_minutes;

  return (
    <>
      <div className="summary">
        <div className="total">
          <span>Time watched</span>
          <strong>{duration(totals.minutes)}</strong>
          {compared && <span className="muted">{compared}</span>}
        </div>
        <dl className="stats">
          <Stat label="Episodes" value={totals.viewings.toLocaleString("en-GB")} note={`in ${count(totals.shows, "series", "series")}`} />
          <Stat label="Rewatching" value={duration(totals.rewatch_minutes)} note={`${rewatchShare}% of the time`} />
          <Stat
            label="Days in a row"
            value={String(stats.streak.current)}
            note={`Longest: ${stats.streak.longest}`}
          />
          <Stat label="Still to watch" value={duration(stats.backlog.minutes)} note={count(stats.backlog.episodes, "episode")} />
        </dl>
      </div>
      {totals.viewings === 0 ? (
        <p className="empty">Nothing watched in this period.</p>
      ) : (
        <div className="panels">
          {dated && (
            <Panel title={{ day: "Time per day", month: "Time per month", year: "Time per year" }[stats.bucket]} side={<TimeLegend soFar={stats.bucket !== "day"} />} wide>
              <TimeChart stats={stats} />
              {totals.undated_minutes > 0 && (
                <p className="muted">{duration(totals.undated_minutes)} has no date, so it is not shown here.</p>
              )}
            </Panel>
          )}
          <Panel title="Most watched" side={<TimeLegend />}>
            <ShowBars shows={stats.shows} />
          </Panel>
          <div className="panel-stack">
            {stats.genres.length > 0 && (
              <Panel title="Genres">
                <GenreBars genres={stats.genres} />
              </Panel>
            )}
            {dated && (
              <Panel
                title="By weekday"
                side={
                  stats.biggest_day && (
                    <span className="muted">
                      Best day: {longDate(stats.biggest_day.day)}, {duration(stats.biggest_day.minutes)}
                    </span>
                  )
                }
              >
                <WeekdayBars weekdays={stats.weekdays} />
              </Panel>
            )}
          </div>
          {stats.calendar.length > 0 && (
            <Panel title="Day by day" wide>
              <YearCalendar calendar={stats.calendar} today={stats.today} />
            </Panel>
          )}
        </div>
      )}
    </>
  );
}

export function Trends() {
  const { query } = useRoute();
  const range = RANGES.find(({ value }) => value === query.get("range"))?.value ?? "12m";
  const { data, error, mutate } = useStats(range);

  return (
    <>
      <div className="page-head">
        <h1>Trends</h1>
        <fieldset className="segmented">
          <legend className="sr-only">Period</legend>
          {RANGES.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name="range" checked={range === value} onChange={() => setQuery("range", value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </div>
      {data?.range === range ? (
        <Dashboard stats={data} />
      ) : error ? (
        <Problem error={error} onRetry={() => void mutate()} />
      ) : data ? (
        <div className="stale" aria-busy="true">
          <Dashboard stats={data} />
        </div>
      ) : (
        <Loading />
      )}
    </>
  );
}
