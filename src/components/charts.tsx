import { useState, type ReactNode } from "react";
import { duration, hours, longDate, monthName, monthYear, shortDate } from "../lib/format.ts";
import type { Stats } from "../lib/types.ts";
import { Artwork } from "./ui.tsx";

/** Round axis steps: 1, 2, 2.5 or 5 times a power of ten, in hours. */
export function axis(maxMinutes: number): { top: number; ticks: number[] } {
  const max = Math.max(maxMinutes / 60, 0.1);
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((size) => size * 4 >= max)!;
  const steps = Math.ceil(max / step - 1e-9);
  return { top: steps * step * 60, ticks: Array.from({ length: steps + 1 }, (_, i) => i * step * 60) };
}

function TableView({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="table-view">
      <summary>Show as table</summary>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {head.map((cell) => (
                <th key={cell} scope="col">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, column) => (column === 0 ? <th key={column} scope="row">{cell}</th> : <td key={column}>{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export const TimeLegend = ({ soFar }: { soFar?: boolean }) => (
  <ul className="legend">
    <li className="once">First time</li>
    <li className="again">Rewatch</li>
    {soFar && <li className="striped">So far</li>}
  </ul>
);

const bucketName = { day: longDate, month: monthYear, year: (day: string) => day.slice(0, 4) };
const bucketTick = { day: shortDate, month: monthName, year: (day: string) => day.slice(0, 4) };

/** Time per day, month or year, split into first time and rewatch. */
export function TimeChart({ stats }: { stats: Stats }) {
  const [active, setActive] = useState<number | null>(null);
  const { buckets, bucket } = stats;
  const { top, ticks } = axis(Math.max(...buckets.map((item) => item.first + item.rewatch)));
  const last = buckets.length - 1;
  const every = Math.ceil(buckets.length / 4);
  const shown = active === null ? undefined : buckets[active];

  return (
    <>
      <div className="time-chart" aria-hidden="true" onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}>
        <div className="grid-lines">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
              <i>{hours(tick)}</i>
            </span>
          ))}
        </div>
        <div className="columns">
          {buckets.map((item, index) => (
            <div
              key={item.start}
              className={`column${index === active ? " active" : ""}${index === last && bucket !== "day" ? " so-far" : ""}`}
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
            >
              <span className="bar">
                {item.rewatch > 0 && <span className="again" style={{ height: `${(item.rewatch / top) * 100}%` }} />}
                {item.first > 0 && <span className="once" style={{ height: `${(item.first / top) * 100}%` }} />}
              </span>
              {(last - index) % every === 0 && <span className="tick">{bucketTick[bucket](item.start)}</span>}
            </div>
          ))}
        {shown && active !== null && (
          // Slides from left-aligned to right-aligned along the chart, so it never leaves it.
          <div className="chart-tip" style={{ left: `${(active / last || 0) * 100}%`, translate: `${(active / last || 0) * -100}%` }}>
            <strong>
              {bucketName[bucket](shown.start)}
              {active === last && bucket !== "day" && ", so far"}
            </strong>
            <span>{duration(shown.first + shown.rewatch)}</span>
            {shown.rewatch > 0 && <span>{duration(shown.rewatch)} rewatching</span>}
          </div>
        )}
        </div>
      </div>
      <TableView
        head={["When", "First time", "Rewatch"]}
        rows={buckets
          .filter((item) => item.viewings > 0)
          .map((item) => [bucketName[bucket](item.start), duration(item.first), duration(item.rewatch)])
          .reverse()}
      />
    </>
  );
}

/** Series by time. Names and values are written out, so colour is never the only clue. */
export function ShowBars({ shows }: { shows: Stats["shows"] }) {
  const max = Math.max(...shows.map((show) => show.first + show.rewatch));
  return (
    <ol className="show-bars">
      {shows.map((show) => (
        <li key={show.id}>
          <a href={`#/show/${show.id}`}>
            <Artwork src={show.poster} kind="poster" />
            <span className="show-bar-text">
              <strong>{show.name}</strong>
              <span className="bar-line" aria-hidden="true">
                {show.first > 0 && <span className="once" style={{ width: `${(show.first / max) * 100}%` }} />}
                {show.rewatch > 0 && <span className="again" style={{ width: `${(show.rewatch / max) * 100}%` }} />}
              </span>
              <span className="muted">
                {duration(show.first + show.rewatch)}
                {show.rewatch > 0 && (show.first > 0 ? `, ${duration(show.rewatch)} rewatching` : ", all rewatching")}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

export function GenreBars({ genres }: { genres: Stats["genres"] }) {
  const max = Math.max(...genres.map((genre) => genre.minutes));
  return (
    <ul className="genre-bars">
      {genres.map((genre) => (
        <li key={genre.name}>
          <span>{genre.name}</span>
          <span className="bar-line" aria-hidden="true">
            <span className="once" style={{ width: `${(genre.minutes / max) * 100}%` }} />
          </span>
          <span className="value">{duration(genre.minutes)}</span>
        </li>
      ))}
    </ul>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WeekdayBars({ weekdays }: { weekdays: number[] }) {
  const max = Math.max(...weekdays, 1);
  return (
    <ul className="weekday-bars">
      {weekdays.map((minutes, index) => (
        <li key={WEEKDAYS[index]}>
          <span className="value">{minutes > 0 ? hours(minutes < 60 ? minutes : Math.round(minutes / 60) * 60) : ""}</span>
          <span className="bar-slot" aria-hidden="true">
            <span className="once" style={{ height: `${(minutes / max) * 100}%` }} />
          </span>
          <span>{WEEKDAYS[index]}</span>
        </li>
      ))}
    </ul>
  );
}

const LEVELS = [1, 60, 120, 240]; // Minutes where each darker shade begins.
const levelOf = (minutes: number) => LEVELS.filter((start) => minutes >= start).length;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** One square per day over the last year, darker for more time. */
export function YearCalendar({ calendar, today }: { calendar: Stats["calendar"]; today: string }) {
  const [active, setActive] = useState<string | null>(null);
  const byDay = new Map(calendar.map((item) => [item.day, item.minutes]));
  const end = Date.parse(today);
  const weekday = (new Date(end).getUTCDay() + 6) % 7;
  const start = end - (52 * 7 + weekday) * DAY;
  const weeks = Array.from({ length: 53 }, (_, week) =>
    Array.from({ length: 7 }, (__, day) => isoDay(start + (week * 7 + day) * DAY)).filter((day) => day <= today),
  );
  const label = (day: string) => `${longDate(day)}: ${byDay.has(day) ? duration(byDay.get(day)!) : "nothing"}`;

  return (
    <>
      <div className="calendar" aria-hidden="true" onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}>
        {weeks.map((days, week) => {
          const first = days.find((day) => day.endsWith("-01"));
          return (
            <div key={days[0]} className="week">
              <span className="month">{first && week < 52 ? monthName(first) : ""}</span>
              {days.map((day) => (
                <span
                  key={day}
                  className={`day level-${levelOf(byDay.get(day) ?? 0)}`}
                  onPointerEnter={() => setActive(day)}
                  onPointerDown={() => setActive(day)}
                />
              ))}
            </div>
          );
        })}
      </div>
      <div className="calendar-foot">
        <span className="muted">{active ? label(active) : "Pick a day"}</span>
        <span className="scale" aria-hidden="true">
          Less
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} className={`day level-${level}`} />
          ))}
          More
        </span>
      </div>
      <TableView head={["Day", "Time"]} rows={calendar.toReversed().map((item) => [longDate(item.day), duration(item.minutes)])} />
    </>
  );
}
