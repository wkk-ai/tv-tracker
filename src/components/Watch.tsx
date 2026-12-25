import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { api } from "../lib/api.ts";
import { refresh, tickEpisode } from "../lib/data.ts";
import { count, localDay } from "../lib/format.ts";
import type { Scope, WatchDate } from "../lib/types.ts";
import { useToast } from "./Toast.tsx";
import { WatchDialog } from "./WatchDialog.tsx";

type Watch = {
  /** True while a change is being saved. Buttons wait, so a double tap counts once. */
  busy: boolean;
  mark: (showId: number, scope: Scope, title: string, date?: WatchDate) => Promise<void>;
  unmark: (showId: number, scope: Scope) => Promise<void>;
  /** Runs any other change, then refreshes every screen. */
  run: (action: () => Promise<unknown>, done?: string) => Promise<void>;
};

const WatchContext = createContext<Watch | null>(null);

export function useWatch(): Watch {
  const watch = useContext(WatchContext);
  if (!watch) throw new Error("useWatch needs WatchProvider");
  return watch;
}

/** Lives above the pages, so "Undo" and "Change date" keep working after moving to another page. */
export function WatchProvider({ children }: { children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [redate, setRedate] = useState<{ batch: string; title: string } | null>(null);
  const notify = useToast();

  const watch = useMemo<Watch>(() => {
    async function run(action: () => Promise<unknown>, done?: string) {
      setBusy(true);
      try {
        await action();
        if (done) notify(done);
      } catch (error) {
        notify((error as Error).message);
      }
      await refresh().catch(() => undefined); // Each screen reports its own loading problem.
      setBusy(false);
    }
    return {
      busy,
      run,
      mark(showId, scope, title, date = localDay()) {
        const batch = crypto.randomUUID();
        if (scope.episode) void tickEpisode(showId, scope.episode, 1);
        return run(async () => {
          const { added } = await api.mark(showId, scope, date, batch);
          notify(scope.episode ? `${title} marked` : `${title}: ${count(added, "episode")} marked`, [
            { label: "Change date", run: () => setRedate({ batch, title }) },
            { label: "Undo", run: () => void run(() => api.undo(batch), "Undone") },
          ]);
        });
      },
      unmark(showId, scope) {
        if (scope.episode) void tickEpisode(showId, scope.episode, -1);
        return run(async () => {
          const { removed } = await api.unmark(showId, scope);
          notify(`${count(removed, "viewing")} removed`);
        });
      },
    };
  }, [busy, notify]);

  return (
    <WatchContext value={watch}>
      {children}
      {redate && (
        <WatchDialog
          title={redate.title}
          confirm="Save date"
          firstTime
          onClose={() => setRedate(null)}
          onConfirm={(date) => {
            setRedate(null);
            void watch.run(() => api.redate(redate.batch, date), "Date changed");
          }}
        />
      )}
    </WatchContext>
  );
}
