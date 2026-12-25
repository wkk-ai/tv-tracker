# TV Time

My own TV series tracker, for personal use. Not connected to the former TV Time app or its company. It remembers which episodes I watched, how many times, and how long it all took.

**Site:** https://wkk-ai.github.io/tv-tracker/

## What it does

- **Watch next:** the next episode of every series in progress, one tap to mark it, and what comes out soon.
- **Browse:** about 4,600 popular series with posters, new ones, best rated, by genre, plus search over everything. Tap a poster to read about it, then add it or mark it as seen.
- **Profiles:** each person has a separate database: series, history, trends and theme never mix. The browser remembers who used it last. One password for all.
- **Library:** all series with posters, progress and time spent. Filter and sort.
- **Series page:** seasons and episodes with pictures. Mark an episode, a season or everything.
- **Rewatching:** mark a series again and its time counts again. Teal means first time, amber means seen again. "Start rewatch" puts a finished series back in Watch next.
- **Trends:** total time, rewatch share, time per day, month or year, top series, genres, days of the week, a year calendar, streaks, and time still to watch.
- **Old series:** pick today, the day each episode came out, another day, or "I don't remember". Viewings without a date count in the total but not in the charts.
- **Episode length:** TVmaze often counts ad breaks. Each series has its own correction.
- **Backup:** Settings, Download my history.

## How it works

| Part | Where |
| --- | --- |
| Site (React, Vite) | GitHub Pages, published on every push to `main` |
| API (`api/`) | Neon Function `tvtracker`, Neon project `tv-tracker` |
| Database (`db/schema.sql`) | Neon Postgres: `shows`, `episodes`, `watches` |
| Profiles | Function setting `PROFILES`: one database per person |
| Series data and pictures | [TVmaze](https://www.tvmaze.com/api), CC BY-SA, no key needed |

The API asks for the app password on every request. It is stored in Neon as `APP_KEY`, never in this code.

## Run it on a computer

Needs Node 24 and a local Postgres.

```bash
createdb tvtracker && createdb tvtracker_2 && createdb tvtracker_test && createdb tvtracker_test_2
npm install
npm run dev             # invented series; add "-- --real" for the real TVmaze
node dev/seed.ts        # optional sample history
```

The local password is `dev`.

## Check it

```bash
npm run lint && npm test && npm run build
node tests/browser-flow.mjs   # with npm run dev running
```

## Update the Browse list

GitHub collects it again once a week. By hand: `node dev/catalog.ts`, which rewrites `public/catalog.json`.

## Add a profile

1. Create a database in the Neon project and run `db/schema.sql` in it.
2. Deploy the function with the new person in `PROFILES`, a JSON list of `id`, `name` and `database`. The first one also gets requests that name no profile.

A change to `db/schema.sql` must be run in every profile's database.

## Update the API

```bash
npm run build:api
zip -9 -j function.zip dist-api/index.mjs
# upload to Neon: deploy_function, slug tvtracker
```

## Skills used by Claude

`.claude/skills/` holds the coding skills used here: `frontend-design` and `webapp-testing` (Anthropic), `react-best-practices` and `web-design-guidelines` (Vercel), `code-review-and-quality`, `security-and-hardening`, `performance-optimization`, `accessibility-engineering` and `test-driven-development` (Addy Osmani), and `supabase-postgres-best-practices` (Supabase).
