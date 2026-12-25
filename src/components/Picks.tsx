import { Check, Plus } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { api, previewShow } from "../lib/api.ts";
import type { Pick } from "../lib/catalog.ts";
import { refresh, useLibrary } from "../lib/data.ts";
import { count, duration } from "../lib/format.ts";
import { useToast } from "./Toast.tsx";
import { Artwork, Dialog } from "./ui.tsx";
import { useWatch } from "./Watch.tsx";

const factsOf = (pick: Pick) =>
  [pick.premiered?.slice(0, 4), pick.rating !== null && `★ ${pick.rating.toFixed(1)}`].filter(Boolean).join(", ");

function Card({ pick, owned, busy, eager, onOpen, onAdd }: { pick: Pick; owned: boolean; busy: boolean; eager: boolean; onOpen: () => void; onAdd: () => void }) {
  const face = (
    <>
      <Artwork src={pick.poster} kind="poster" eager={eager} />
      <strong>{pick.name}</strong>
      <span className="muted">{factsOf(pick) || "\u00a0"}</span>
    </>
  );
  return (
    <li className="pick">
      {owned ? (
        <a className="pick-face" href={`#/show/${pick.id}`}>
          {face}
        </a>
      ) : (
        <button type="button" className="pick-face" aria-haspopup="dialog" onClick={onOpen}>
          {face}
        </button>
      )}
      {owned ? (
        <span className="pick-corner owned" role="img" aria-label="In your library">
          <Check size={20} aria-hidden="true" />
        </span>
      ) : (
        <button type="button" className="pick-corner tip-left" disabled={busy} aria-label={`Add ${pick.name}`} data-tip="Add" onClick={onAdd}>
          <Plus size={20} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

function Preview({ pick, onClose, onAdd, onSeen }: { pick: Pick; onClose: () => void; onAdd: () => void; onSeen: () => void }) {
  const { data, error } = useSWR(["preview", pick.id], () => previewShow(pick.id), { revalidateOnFocus: false });
  const size = data && data.episodes > 0 && [count(data.episodes, "episode"), data.minutes > 0 && duration(data.minutes)].filter(Boolean).join(", ");
  return (
    <Dialog title={pick.name} onClose={onClose}>
      <div className="preview">
        <Artwork src={pick.poster} kind="poster" eager />
        <div>
          <p>{factsOf(pick)}</p>
          <p className="muted">{pick.genres.join(", ")}</p>
          <p className="muted">{data ? size || "No episodes out yet" : error ? "" : "Loading…"}</p>
        </div>
      </div>
      {error && <p className="muted">{(error as Error).message}</p>}
      {data?.summary && <p className="preview-summary">{data.summary}</p>}
      <div className="dialog-actions">
        <button type="button" className="button primary" onClick={onAdd}>
          <Plus size={18} aria-hidden="true" /> Add
        </button>
        {data && data.episodes > 0 && (
          <button type="button" className="button" onClick={onSeen}>
            <Check size={18} aria-hidden="true" /> Seen it all
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** A grid of series to pick from: tap a poster for details, or the plus to add it at once. */
export function Picks({ picks }: { picks: Pick[] }) {
  const library = useLibrary();
  const notify = useToast();
  const { mark } = useWatch();
  const [adding, setAdding] = useState<number[]>([]);
  const [open, setOpen] = useState<Pick | null>(null);
  const owned = new Set(library.data?.map((show) => show.id));

  async function add(pick: Pick, seen = false) {
    setOpen(null);
    setAdding((current) => [...current, pick.id]);
    try {
      await api.add(pick.id);
      if (seen) mark(pick.id, {}, pick.name, null);
      else notify(`${pick.name} added`, [{ label: "Open", run: () => void (window.location.hash = `/show/${pick.id}`) }]);
      await refresh();
    } catch (error) {
      notify((error as Error).message, [], () => void add(pick, seen));
    } finally {
      setAdding((current) => current.filter((id) => id !== pick.id));
    }
  }

  return (
    <>
      <ul className="posters">
        {picks.map((pick, index) => (
          <Card
            key={pick.id}
            pick={pick}
            owned={owned.has(pick.id)}
            busy={adding.includes(pick.id) || !library.data}
            eager={index < 12}
            onOpen={() => setOpen(pick)}
            onAdd={() => void add(pick)}
          />
        ))}
      </ul>
      {open && <Preview pick={open} onClose={() => setOpen(null)} onAdd={() => void add(open)} onSeen={() => void add(open, true)} />}
    </>
  );
}
