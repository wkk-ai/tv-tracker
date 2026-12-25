// All SQL lives here. $1 is always today's date on Will's device, unless noted.

// An episode is out when its date has passed. Without a date, it is out if the series ended or a later one is out.
const AIRED = `(e.airdate <= $1::date or (e.airdate is null and (s.status = 'Ended' or exists (
  select 1 from episodes later
  where later.show_id = e.show_id and later.airdate <= $1::date and (later.season, later.number) > (e.season, e.number)
))))`;
const MINUTES = "coalesce(s.minutes_override, e.runtime, s.average_runtime, 0)";

const EPISODE_ROWS = `
  select e.*, ${AIRED} as aired, ${MINUTES}::int as minutes, coalesce(w.times, 0)::int as times, w.last_watched,
         -- Seen before, but not yet since "Start rewatch".
         coalesce(w.last_marked < s.rewatch_since, false) as due_again
  from episodes e
  join shows s on s.id = e.show_id
  left join (
    select episode_id, count(*) as times, max(watched_on) as last_watched, max(created_at) as last_marked
    from watches
    where $2::int is null or episode_id in (select id from episodes where show_id = $2::int)
    group by episode_id
  ) w on w.episode_id = e.id`;

const EPISODE_JSON = (alias: string) => `json_build_object(
  'id', ${alias}.id, 'season', ${alias}.season, 'number', ${alias}.number, 'name', ${alias}.name,
  'airdate', ${alias}.airdate, 'minutes', ${alias}.minutes, 'image', ${alias}.image)`;

// 'aired' uses each episode's own date. An episode without one stays undated.
const WATCH_DAY = (airdate: string, choice: string) => `
  case when ${choice}::text = 'aired' then case when ${airdate} <= $1::date then ${airdate} end
       else nullif(${choice}::text, 'aired')::date end`;

/**
 * Series cards. $2 is a series id, or null for all of them.
 * "rounds" is how often everything up to the first unseen episode was watched, so a new
 * episode does not erase that a series was seen twice.
 */
export const LIBRARY = `
with rows as (${EPISODE_ROWS} where $2::int is null or e.show_id = $2::int),
ep as (
  select *, bool_or(aired and times = 0) over (partition by show_id order by season, number, id) as past_gap from rows
),
totals as (
  select show_id,
         count(*)::int as episodes,
         count(*) filter (where aired)::int as aired,
         count(*) filter (where aired and times > 0)::int as watched,
         coalesce(min(times) filter (where aired and not past_gap), 0)::int as rounds,
         coalesce(sum(times), 0)::int as viewings,
         coalesce(sum(times * minutes), 0)::int as minutes,
         coalesce(sum(greatest(times - 1, 0) * minutes), 0)::int as rewatch_minutes,
         count(*) filter (where aired and (times = 0 or due_again))::int as due,
         count(*) filter (where aired and due_again)::int as due_again,
         coalesce(sum(minutes) filter (where aired and (times = 0 or due_again)), 0)::int as minutes_left,
         max(last_watched) as last_watched
  from ep group by show_id
),
next_up as (
  select distinct on (show_id) show_id, ${EPISODE_JSON("ep")} as episode
  from ep where aired and (times = 0 or due_again)
  order by show_id, season, number
),
coming as (
  select distinct on (show_id) show_id, ${EPISODE_JSON("ep")} as episode
  from ep where airdate > $1::date
  order by show_id, airdate, season, number
)
select coalesce(json_agg(json_build_object(
  'id', s.id, 'name', s.name, 'status', s.status, 'premiered', s.premiered, 'ended', s.ended,
  'network', s.network, 'genres', s.genres, 'poster', s.poster, 'added_at', s.added_at,
  'favorite', s.favorite, 'stopped', s.stopped, 'rewatching', coalesce(t.due_again, 0) > 0,
  'episodes', coalesce(t.episodes, 0), 'aired', coalesce(t.aired, 0), 'watched', coalesce(t.watched, 0),
  'rounds', coalesce(t.rounds, 0), 'viewings', coalesce(t.viewings, 0),
  'minutes', coalesce(t.minutes, 0), 'rewatch_minutes', coalesce(t.rewatch_minutes, 0),
  'due', coalesce(t.due, 0), 'minutes_left', coalesce(t.minutes_left, 0), 'last_watched', t.last_watched,
  'next', n.episode, 'coming', c.episode
) order by s.name), '[]') as data
from shows s
left join totals t on t.show_id = s.id
left join next_up n on n.show_id = s.id
left join coming c on c.show_id = s.id
where $2::int is null or s.id = $2::int`;

/** Everything about one series beyond its card. $2 is the series id. */
export const SHOW_DETAIL = `
select json_build_object(
  'summary', s.summary, 'poster_large', s.poster_large, 'tvmaze_url', s.tvmaze_url,
  'average_runtime', s.average_runtime, 'minutes_override', s.minutes_override,
  'list', (
    select coalesce(json_agg(json_build_object(
      'id', ep.id, 'season', ep.season, 'number', ep.number, 'name', ep.name, 'airdate', ep.airdate,
      'minutes', ep.minutes, 'image', ep.image, 'summary', ep.summary,
      'aired', coalesce(ep.aired, false), 'times', ep.times, 'due_again', ep.due_again,
      'last_watched', ep.last_watched
    ) order by ep.season, ep.number), '[]')
    from (${EPISODE_ROWS} where e.show_id = $2::int) ep
  )
) as data
from shows s where s.id = $2::int`;

/**
 * Adds a series or refreshes it. $1 is the TVmaze record as JSON, $2 true to only refresh one still in the library.
 * Will's own settings and history are kept.
 */
export const SAVE_SHOW = `
with input as (select $1::jsonb as doc),
saved as (
  insert into shows (id, name, status, premiered, ended, network, language, genres, poster, poster_large,
                     summary, average_runtime, tvmaze_url)
  select (doc->>'id')::int, doc->>'name', doc->>'status', (doc->>'premiered')::date, (doc->>'ended')::date,
         doc->>'network', doc->>'language', array(select jsonb_array_elements_text(doc->'genres')),
         doc->>'poster', doc->>'poster_large', doc->>'summary', (doc->>'average_runtime')::smallint, doc->>'tvmaze_url'
  from input
  where not $2::boolean or exists (select 1 from shows where id = (doc->>'id')::int)
  on conflict (id) do update set
    name = excluded.name, status = excluded.status, premiered = excluded.premiered, ended = excluded.ended,
    network = excluded.network, language = excluded.language, genres = excluded.genres, poster = excluded.poster,
    poster_large = excluded.poster_large, summary = excluded.summary, average_runtime = excluded.average_runtime,
    tvmaze_url = excluded.tvmaze_url, synced_at = now()
  returning id
),
incoming as (
  select x.* from input, jsonb_to_recordset(doc->'episodes') as x(
    id int, season int, number int, name text, airdate date, runtime smallint, image text, summary text)
),
upserted as (
  insert into episodes (id, show_id, season, number, name, airdate, runtime, image, summary)
  select i.id, saved.id, i.season, i.number, i.name, i.airdate, i.runtime, i.image, i.summary from incoming i, saved
  on conflict (id) do update set
    show_id = excluded.show_id, season = excluded.season, number = excluded.number, name = excluded.name,
    airdate = excluded.airdate, runtime = excluded.runtime, image = excluded.image, summary = excluded.summary
  returning id
),
-- TVmaze sometimes gives the same episode a new id. Its viewings move to the new one.
replaced as (
  select e.id as old_id, min(i.id) as new_id
  from saved
  join episodes e on e.show_id = saved.id
  join incoming i on i.season = e.season and i.number = e.number
  where not exists (select 1 from incoming same where same.id = e.id)
    -- An id already known under another number is a different episode.
    and not exists (
      select 1 from episodes known
      where known.id = i.id and (known.season, known.number) is distinct from (e.season, e.number)
    )
  group by e.id
),
-- If TVmaze listed one episode twice, both copies can hold the same marking. Only one of them can move.
moving as (
  select distinct on (r.new_id, w.batch) w.id, r.new_id
  from watches w join replaced r on r.old_id = w.episode_id
  where not exists (select 1 from watches there where there.episode_id = r.new_id and there.batch = w.batch)
  order by r.new_id, w.batch, w.id
),
moved as (
  update watches w set episode_id = m.new_id from moving m where w.id = m.id returning w.id
),
-- Episodes TVmaze dropped go away too, unless Will has watched them.
dropped as (
  delete from episodes e using saved
  where e.show_id = saved.id
    and not exists (select 1 from incoming i where i.id = e.id)
    and not exists (select 1 from watches w where w.episode_id = e.id and w.id not in (select id from moving))
  returning e.id
)
select json_build_object('id', (select id from saved), 'episodes', (select count(*) from upserted)) as data`;

const SYNC_EVERY = "case when status = 'Ended' then interval '30 days' else interval '20 hours' end";

/** Takes the next series due for a check and stamps them, so one that keeps failing cannot block the rest. $1 is how many. */
export const CLAIM_STALE = `
with claimed as (
  update shows set synced_at = now()
  where id in (select id from shows where synced_at < now() - ${SYNC_EVERY} order by synced_at limit $1::int)
  returning id
)
select coalesce(json_agg(id), '[]') as data from claimed`;

/** Puts series that failed back in line for an hour from now. $1 is a JSON list of ids. */
export const RETRY_SYNC = `
with again as (
  update shows set synced_at = now() - ${SYNC_EVERY} + interval '1 hour'
  where id in (select value::int from json_array_elements_text($1::json)) returning id
)
select json_build_object('waiting', (select count(*) from again)) as data`;

/** $1 id, $2 JSON with only the settings to change. */
export const UPDATE_SHOW = `
with patch as (select $2::jsonb as doc)
update shows set
  favorite = coalesce((doc->>'favorite')::boolean, favorite),
  stopped = coalesce((doc->>'stopped')::boolean, stopped),
  minutes_override = case when doc ? 'minutes_override' then (doc->>'minutes_override')::smallint else minutes_override end,
  rewatch_since = case
    when not doc ? 'rewatching' then rewatch_since
    when (doc->>'rewatching')::boolean then now()
  end
from patch where id = $1::int
returning json_build_object('id', id) as data`;

export const DELETE_SHOW = `
with history as (
  delete from watches where episode_id in (select id from episodes where show_id = $1::int) returning id
)
delete from shows where id = $1::int returning json_build_object('id', id) as data`;

/**
 * Marks viewings. $2 series, $3 season or null, $4 episode or null, $5 batch, $6 date, 'aired' or null (unknown).
 * One episode always gains one viewing. A season or series that is not complete gets its missing
 * episodes: first those never seen, then those still due in a rewatch. A complete one gains a whole viewing.
 */
export const ADD_WATCHES = `
with ep as (${EPISODE_ROWS} where e.show_id = $2::int
    and ($3::int is null or e.season = $3::int) and ($4::int is null or e.id = $4::int)),
scope as (select * from ep where $4::int is not null or aired),
added as (
  insert into watches (episode_id, watched_on, batch)
  select id, ${WATCH_DAY("airdate", "$6")}, $5::uuid
  from scope
  where not exists (select 1 from watches where batch = $5::uuid)
    and ($4::int is not null or case
      when (select bool_or(times = 0) from scope) then times = 0
      when (select bool_or(due_again) from scope) then due_again
      else true
    end)
  on conflict (episode_id, batch) do nothing
  returning id
)
select json_build_object(
  'known', exists (select 1 from shows where id = $2::int),
  'added', (select count(*) from added),
  'times', (select max(times) from scope) + (select count(*) from added)
) as data`;

/** $1 batch. */
export const UNDO_BATCH = `
with gone as (delete from watches where batch = $1::uuid returning id)
select json_build_object('removed', (select count(*) from gone)) as data`;

/** $1 today, $2 batch, $3 date, 'aired' or null. */
export const REDATE_BATCH = `
with changed as (
  update watches w
  set watched_on = ${WATCH_DAY("e.airdate", "$3")}
  from episodes e where e.id = w.episode_id and w.batch = $2::uuid
  returning w.id
)
select json_build_object('changed', (select count(*) from changed)) as data`;

/** Takes back what was marked last within an episode, season or series. $1 series, $2 season or null, $3 episode or null. */
export const REMOVE_WATCHES = `
with scope as (
  select w.id, w.batch from watches w join episodes e on e.id = w.episode_id
  where e.show_id = $1::int and ($2::int is null or e.season = $2::int) and ($3::int is null or e.id = $3::int)
),
gone as (
  delete from watches where id in (
    select id from scope where batch = (select batch from scope order by id desc limit 1)
  ) returning id
)
select json_build_object(
  'known', exists (select 1 from shows where id = $1::int),
  'removed', (select count(*) from gone)
) as data`;

/** $1 today, $2 first day or null for all time, $3 bucket: day, month or year. */
export const STATS = `
with log as materialized (select * from watch_log),
span as (
  select coalesce($2::date, (select min(watched_on) from log), $1::date) as first_day,
         $1::date as last_day
),
period as (select l.* from log l where $2::date is null or l.watched_on between $2::date and $1::date),
before as (
  select l.* from log l
  where $2::date is not null
    and l.watched_on >= $2::date - ($1::date - $2::date + 1) and l.watched_on < $2::date
),
buckets as (
  select bucket::date as start,
         coalesce(sum(p.minutes) filter (where not p.is_rewatch), 0)::int as first_minutes,
         coalesce(sum(p.minutes) filter (where p.is_rewatch), 0)::int as rewatch_minutes,
         count(p.id)::int as viewings
  from span, generate_series(date_trunc($3, first_day::timestamp), last_day::timestamp, ('1 ' || $3)::interval) bucket
  left join period p on date_trunc($3, p.watched_on::timestamp) = bucket
  group by bucket
),
per_show as (
  select show_id,
         coalesce(sum(minutes) filter (where not is_rewatch), 0)::int as first_minutes,
         coalesce(sum(minutes) filter (where is_rewatch), 0)::int as rewatch_minutes,
         count(*)::int as viewings
  from period group by show_id
),
-- A series with three genres gives a third of its time to each, so the bars add up to the total.
per_genre as (
  select genre, sum((p.first_minutes + p.rewatch_minutes)::numeric / cardinality(g.genres))::int as minutes
  from per_show p
  join shows s on s.id = p.show_id
  cross join lateral (select case when s.genres = '{}' then array['Other'] else s.genres end as genres) g
  cross join lateral unnest(g.genres) as genre
  group by genre
),
weekdays as (
  select d as weekday, coalesce(sum(p.minutes), 0)::int as minutes
  from generate_series(1, 7) d left join period p on extract(isodow from p.watched_on) = d
  group by d
),
days as (select watched_on as day, sum(minutes)::int as minutes from log where watched_on <= $1::date group by watched_on),
runs as (
  select count(*)::int as length, max(day) as last_day
  from (select day, day - (row_number() over (order by day))::int as run from days) d group by run
),
backlog as (
  select coalesce(sum(${MINUTES}), 0)::int as minutes, count(*)::int as episodes
  from episodes e join shows s on s.id = e.show_id
  where not s.stopped and ${AIRED} and not exists (select 1 from watches w where w.episode_id = e.id)
)
select json_build_object(
  'totals', (select json_build_object(
      'minutes', coalesce(sum(minutes), 0)::int,
      'rewatch_minutes', coalesce(sum(minutes) filter (where is_rewatch), 0)::int,
      'viewings', count(*)::int,
      'shows', count(distinct show_id)::int,
      'undated_minutes', coalesce(sum(minutes) filter (where watched_on is null), 0)::int) from period),
  'previous_minutes', case when $2::date is not null then (select coalesce(sum(minutes), 0)::int from before) end,
  'buckets', (select json_agg(json_build_object('start', start, 'first', first_minutes, 'rewatch', rewatch_minutes,
      'viewings', viewings) order by start) from buckets),
  'shows', (select coalesce(json_agg(top), '[]') from (
      select s.id, s.name, s.poster, p.first_minutes as first, p.rewatch_minutes as rewatch, p.viewings
      from per_show p join shows s on s.id = p.show_id
      order by p.first_minutes + p.rewatch_minutes desc, s.name limit 8) top),
  'genres', (select coalesce(json_agg(g), '[]') from (
      select genre as name, minutes from per_genre where minutes > 0 order by minutes desc, genre limit 8) g),
  'weekdays', (select json_agg(minutes order by weekday) from weekdays),
  'calendar', (select coalesce(json_agg(json_build_object('day', day, 'minutes', minutes) order by day), '[]')
      from days where day > $1::date - 371),
  'streak', json_build_object(
      'current', coalesce((select length from runs where last_day >= $1::date - 1 order by last_day desc limit 1), 0),
      'longest', coalesce((select max(length) from runs), 0)),
  'biggest_day', (select json_build_object('day', watched_on, 'minutes', sum(minutes)::int) from period
      where watched_on is not null group by watched_on order by sum(minutes) desc, watched_on desc limit 1),
  'backlog', (select json_build_object('minutes', minutes, 'episodes', episodes) from backlog)
) as data`;

/** Episodes with a future date, for the next 60 days. */
export const UPCOMING = `
select coalesce(json_agg(json_build_object(
  'show', json_build_object('id', s.id, 'name', s.name, 'poster', s.poster),
  'episode', json_build_object('id', e.id, 'season', e.season, 'number', e.number, 'name', e.name,
    'airdate', e.airdate, 'minutes', ${MINUTES}::int, 'image', e.image)
) order by e.airdate, s.name, e.season, e.number), '[]') as data
from episodes e join shows s on s.id = e.show_id
where not s.stopped and e.airdate > $1::date and e.airdate <= $1::date + 60`;

/** The full history, for a backup file. */
export const EXPORT = `
select json_build_object(
  'exported_at', now(),
  'shows', (select coalesce(json_agg(json_build_object('tvmaze_id', id, 'name', name, 'favorite', favorite,
      'stopped', stopped, 'minutes_override', minutes_override) order by name), '[]') from shows),
  'watches', (select coalesce(json_agg(json_build_object('show', s.name, 'tvmaze_episode_id', e.id, 'season', e.season,
      'number', e.number, 'episode', e.name, 'watched_on', w.watched_on) order by w.id), '[]')
    from watches w join episodes e on e.id = w.episode_id join shows s on s.id = e.show_id)
) as data`;
