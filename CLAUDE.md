# TV Time (personal TV tracker)

- One row in `watches` is one viewing. Never store a counter: times and hours are always computed from rows.
- `watched_on` null means "date unknown": it counts in totals, never in charts.
- Teal (`--once`) is first time, amber (`--again`) is seen again. Do not use them for other data.
- All SQL is in `api/queries.ts`. Each query returns one JSON column called `data`.
- Every profile has its own database, chosen in `api/profiles.ts`. Run schema changes in all of them. Names stay in the `PROFILES` setting, not in the code.
- The API bundle is deployed by hand to Neon, so keep it small and free of dependencies.
- Text on screen: English, short, plain words. No jargon.
- Before saying done: `npm run lint`, `npm test`, `npm run build`, then look at the real screens at phone and desktop widths, light and dark.
- Mistakes worth remembering go in `.claude/napkin.md`.
- The saved names that start with `rerun-` (password, theme) come from the old app name. Keep them, or everyone signed in is logged out.
