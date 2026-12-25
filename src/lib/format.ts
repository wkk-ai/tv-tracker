const LOCALE = "en-GB";
const NBSP = "\u00a0";

/** 200 becomes "3 h 20 min", 4530 becomes "3 d 3 h". */
export function duration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total}${NBSP}min`;
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const rest = total % 60;
  if (days > 0) return hours ? `${days}${NBSP}d ${hours}${NBSP}h` : `${days}${NBSP}d`;
  return rest ? `${hours}${NBSP}h ${rest}${NBSP}min` : `${hours}${NBSP}h`;
}

/** Chart labels stay in hours so bars can be compared. */
export function hours(minutes: number): string {
  if (minutes > 0 && minutes < 60) return `${Math.round(minutes)}${NBSP}min`;
  const value = minutes / 60;
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: value < 10 ? 1 : 0 })}${NBSP}h`;
}

export const count = (value: number, one: string, many = `${one}s`) =>
  `${value.toLocaleString(LOCALE)}${NBSP}${value === 1 ? one : many}`;

const parse = (day: string) => new Date(`${day}T00:00:00`);

export const longDate = (day: string) =>
  parse(day).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" });
export const shortDate = (day: string) => parse(day).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
export const weekdayDate = (day: string) =>
  parse(day).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
export const monthName = (day: string) => parse(day).toLocaleDateString(LOCALE, { month: "short" });
export const monthYear = (day: string) =>
  parse(day).toLocaleDateString(LOCALE, { month: "short", year: "numeric" });

export const episodeCode = (episode: { season: number; number: number }) =>
  `S${String(episode.season).padStart(2, "0")}E${String(episode.number).padStart(2, "0")}`;

/** The date on this device, as YYYY-MM-DD. */
export function localDay(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysUntil(day: string, from = localDay()): string {
  const days = Math.round((parse(day).getTime() - parse(from).getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days < 7 ? `In ${days} days` : weekdayDate(day);
}
