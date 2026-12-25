import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "../lib/api.ts";
import { refresh, tickEpisode } from "../lib/data.ts";
import { count, localDay } from "../lib/format.ts";
import type { Scope, WatchDate } from "../lib/types.ts";
import { useToast, type ToastAction } from "./Toast.tsx";
import { WatchDialog } from "./WatchDialog.tsx";

type Watch = {
  /** True while something about this series (or only this episode) is being saved. */
  isBusy: (showId: number, episodeId?: number) => boolean;
  mark: (showId: number, scope: Scope, title: string, date?: WatchDate) => void;
  unmark: (showId: number, scope: Scope) => void;
  /** Runs any other change to a series, then refreshes every screen. */
  change: (showId: number, action: () => Promise<unknown>, done: string) => void;
};

const WatchContext = createContext<Watch | null>(null);

export function useWatch(): Watch {
  const watch = useContext(WatchContext);
  if (!watch) throw new Error("useWatch needs WatchProvider");
  return watch;
}

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

// After a tap the same spot often holds a new button. Staying locked a moment keeps a double tap from counting twice.
const LOCK_TIME = 900;

/** Repeats a call when the answer got lost. Only for calls that are safe to repeat. */
async function persist<T>(action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      const lost = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!lost || attempt === 3) throw error;
      await wait(attempt * 600);
    }
  }
}

/** Lives above the pages, so "Undo" and "Change date" keep working after moving to another page. */
export function WatchProvider({ children }: { children: ReactNode }) {
  const [locks, setLocks] = useState<string[]>([]);
  const [redate, setRedate] = useState<{ title: string; save: (date: WatchDate) => void; cancel: () => void } | null>(null);
  const saving = useRef(0);
  const notify = useToast();

  const watch = useMemo<Watch>(() => {
    /** Locks the buttons, saves, reports a failure and refreshes. Only actions that are safe to repeat offer "Try again". */
    async function save(showId: number, action: () => Promise<void>, episodeId?: number, onFail?: () => void, repeatable = true) {
      const lock = episodeId === undefined ? `${showId}` : `${showId}/${episodeId}`;
      setLocks((current) => [...current, lock]);
      const unlockAt = wait(LOCK_TIME);
      saving.current++;
      try {
        await action();
      } catch (error) {
        onFail?.();
        const gone = error instanceof ApiError && error.status === 404;
        notify((error as Error).message, [], gone || !repeatable ? undefined : () => void save(showId, action, episodeId));
      }
      // Refreshing in the middle of other saves would briefly show old numbers.
      if (--saving.current === 0) await refresh().catch(() => undefined);
      await unlockAt;
      setLocks((current) => current.toSpliced(current.indexOf(lock), 1));
    }

    function mark(showId: number, scope: Scope, title: string, date: WatchDate = localDay()) {
      // The same batch id on every attempt lets the server ignore repeats.
      const batch = crypto.randomUUID();
      const undo = () => void save(showId, async () => {
        await persist(() => api.undo(batch));
        notify("Undone");
      });
      const report = (text: string) => {
        const actions: ToastAction[] = [
          {
            label: "Change date",
            run: () =>
              setRedate({
                title,
                cancel: () => report(text),
                save: (day) =>
                  void save(showId, async () => {
                    await persist(() => api.redate(batch, day));
                    report("Date changed");
                  }),
              }),
          },
          { label: "Undo", run: undo },
        ];
        notify(text, actions);
      };

      const { episode } = scope;
      if (episode !== undefined) tickEpisode(showId, episode, 1);
      void save(
        showId,
        async () => {
          const { added, times } = await persist(() => api.mark(showId, scope, date, batch));
          if (episode === undefined) report(`${title}: ${count(added, "episode")} marked`);
          else report(times > 1 ? `${title} marked, ${times}× now` : `${title} marked`);
        },
        episode,
        () => episode !== undefined && tickEpisode(showId, episode, -1),
      );
    }

    return {
      isBusy: (showId, episodeId) =>
        locks.some((lock) =>
          episodeId === undefined
            ? lock.split("/")[0] === String(showId)
            : lock === String(showId) || lock === `${showId}/${episodeId}`,
        ),
      mark,
      unmark(showId, scope) {
        const { episode } = scope;
        if (episode !== undefined) tickEpisode(showId, episode, -1);
        void save(
          showId,
          async () => {
            const { removed } = await api.unmark(showId, scope);
            notify(`${count(removed, "viewing")} removed`);
          },
          episode,
          () => episode !== undefined && tickEpisode(showId, episode, 1),
          // The answer may have been lost after the removal. Repeating it would take away an older viewing too.
          false,
        );
      },
      change: (showId, action, done) =>
        void save(showId, async () => {
          await action();
          notify(done);
        }),
    };
  }, [locks, notify]);

  return (
    <WatchContext value={watch}>
      {children}
      {redate && (
        <WatchDialog
          title={redate.title}
          confirm="Save date"
          firstTime
          onClose={() => {
            setRedate(null);
            redate.cancel();
          }}
          onConfirm={(date) => {
            setRedate(null);
            redate.save(date);
          }}
        />
      )}
    </WatchContext>
  );
}
