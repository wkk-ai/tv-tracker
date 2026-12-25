import type { Show } from "./types.ts";

export type Status = "watching" | "caught-up" | "finished" | "not-started" | "stopped";

export const STATUS_LABEL: Record<Status, string> = {
  watching: "Watching",
  "caught-up": "Up to date",
  finished: "Finished",
  "not-started": "Not started",
  stopped: "Stopped",
};

export function statusOf(show: Show): Status {
  if (show.stopped) return "stopped";
  if (show.watched === 0) return "not-started";
  if (show.rewatching || show.watched < show.aired) return "watching";
  return show.status === "Ended" ? "finished" : "caught-up";
}
