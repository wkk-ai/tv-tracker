import { Check, Plus } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { useToast } from "../components/Toast.tsx";
import { Artwork, Loading } from "../components/ui.tsx";
import { api, searchShows, type SearchResult } from "../lib/api.ts";
import { refresh, useLibrary } from "../lib/data.ts";
import { setQuery, useRoute } from "../lib/router.ts";
import { useDebounced } from "../lib/useDebounced.ts";

function Result({ result, owned }: { result: SearchResult; owned: boolean }) {
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  async function add() {
    setBusy(true);
    try {
      await api.add(result.id);
      await refresh();
      notify(`${result.name} added`, [
        { label: "Open", run: () => void (window.location.hash = `/show/${result.id}`) },
      ]);
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const facts = [result.premiered?.slice(0, 4), result.network, result.genres.slice(0, 3).join(", ")].filter(Boolean);
  const text = (
    <span className="result-text">
      <strong>{result.name}</strong>
      <span className="muted">{facts.join(", ")}</span>
    </span>
  );
  return (
    <li className="result">
      <Artwork src={result.poster} kind="poster" />
      {owned ? <a href={`#/show/${result.id}`}>{text}</a> : text}
      {owned ? (
        <span className="owned">
          <Check size={18} aria-hidden="true" /> In library
        </span>
      ) : (
        <button type="button" className="button" disabled={busy} aria-label={`Add ${result.name}`} onClick={add}>
          <Plus size={18} aria-hidden="true" /> {busy ? "Adding…" : "Add"}
        </button>
      )}
    </li>
  );
}

export function Find() {
  const { query } = useRoute();
  const asked = query.get("q") ?? "";
  const [text, setText] = useState(asked);
  // Tapping "Find" again clears the address, so the field follows.
  if (text.trim() !== asked) setText(asked);
  const term = useDebounced(text.trim(), 350);
  const library = useLibrary();
  const search = useSWR(term.length > 1 ? ["search", term] : null, () => searchShows(term), { revalidateOnFocus: false });
  const owned = new Set(library.data?.map((show) => show.id));

  return (
    <>
      <div className="page-head">
        <h1>Find</h1>
      </div>
      <search>
        <label className="search-field">
          <span className="sr-only">Series name</span>
          <input
            type="search"
            name="q"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            placeholder="Series name…"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setQuery("q", event.target.value.trim() || null);
            }}
          />
        </label>
      </search>
      <div aria-live="polite">
        {term.length === 1 ? (
          <p className="empty">Type at least 2 letters.</p>
        ) : search.error ? (
          <p className="empty">{(search.error as Error).message}</p>
        ) : term.length > 1 && !search.data ? (
          <Loading />
        ) : term.length > 1 && search.data?.length === 0 ? (
          <p className="empty">No series with that name. Try the original title.</p>
        ) : null}
      </div>
      {term.length > 1 && !search.error && (
        <ul className="results">
          {search.data?.map((result) => (
            <Result key={result.id} result={result} owned={owned.has(result.id)} />
          ))}
        </ul>
      )}
    </>
  );
}
