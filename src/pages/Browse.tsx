import { useState } from "react";
import useSWR from "swr";
import { Picks } from "../components/Picks.tsx";
import { Loading, Problem } from "../components/ui.tsx";
import { searchShows } from "../lib/api.ts";
import { choose, genresOf, useCatalog, type List } from "../lib/catalog.ts";
import { setQuery, useRoute } from "../lib/router.ts";
import { useDebounced } from "../lib/useDebounced.ts";

const LISTS: { value: List; label: string }[] = [
  { value: "popular", label: "Popular" },
  { value: "new", label: "New" },
  { value: "rated", label: "Best rated" },
];
const STEP = 60;

function Catalog({ list, genre }: { list: List; genre: string | null }) {
  const catalog = useCatalog();
  const [limit, setLimit] = useState(STEP);

  if (catalog.error && !catalog.data) return <Problem error={catalog.error as Error} onRetry={() => void catalog.mutate()} />;
  if (!catalog.data) return <Loading />;

  const picks = choose(catalog.data, list, genre);
  return (
    <>
      <div className="toolbar">
        <fieldset className="segmented">
          <legend className="sr-only">List</legend>
          {LISTS.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="list"
                checked={list === value}
                onChange={() => setQuery("list", value === "popular" ? null : value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="select">
          Genre
          <select value={genre ?? ""} onChange={(event) => setQuery("genre", event.target.value || null)}>
            <option value="">All</option>
            {genresOf(catalog.data).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      {picks.length === 0 && <p className="empty">Nothing here. Try another genre.</p>}
      <Picks picks={picks.slice(0, limit)} />
      {picks.length > limit && (
        <button type="button" className="button more" onClick={() => setLimit(limit + STEP)}>
          Show more
        </button>
      )}
    </>
  );
}

function SearchResults({ term }: { term: string }) {
  const search = useSWR(term.length > 1 ? ["search", term] : null, () => searchShows(term), { revalidateOnFocus: false });
  return (
    <>
      <div aria-live="polite">
        {term.length < 2 ? (
          <p className="empty">Type at least 2 letters.</p>
        ) : search.error ? (
          <p className="empty">{(search.error as Error).message}</p>
        ) : !search.data ? (
          <Loading />
        ) : search.data.length === 0 ? (
          <p className="empty">No series with that name. Try the original title.</p>
        ) : null}
      </div>
      {term.length > 1 && !search.error && search.data && <Picks picks={search.data} />}
    </>
  );
}

export function Browse() {
  const { query } = useRoute();
  const asked = query.get("q") ?? "";
  const [text, setText] = useState(asked);
  // Tapping "Browse" again clears the address, so the field follows.
  if (text.trim() !== asked) setText(asked);
  const typed = text.trim();
  const term = useDebounced(typed, 350);
  const list = LISTS.find(({ value }) => value === query.get("list"))?.value ?? "popular";
  const genre = query.get("genre");

  return (
    <>
      <div className="page-head">
        <h1>Browse</h1>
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
            placeholder="Search all series…"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setQuery("q", event.target.value.trim() || null);
            }}
          />
        </label>
      </search>
      {typed ? <SearchResults term={term || typed} /> : <Catalog key={`${list}/${genre}`} list={list} genre={genre} />}
    </>
  );
}
