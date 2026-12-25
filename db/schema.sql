-- Schema for the TV tracker. Safe to run more than once.

create table if not exists shows (
  id               integer primary key,              -- TVmaze show id
  name             text not null,
  status           text not null default 'Unknown',  -- Running, Ended, To Be Determined, In Development
  premiered        date,
  ended            date,
  network          text,
  language         text,
  genres           text[] not null default '{}',
  poster           text,
  poster_large     text,
  summary          text,
  average_runtime  smallint,
  tvmaze_url       text,
  -- Will's own settings
  minutes_override smallint check (minutes_override between 1 and 600),
  favorite         boolean not null default false,
  stopped          boolean not null default false,
  rewatch_since    timestamptz,                      -- set by "Start rewatch": every episode is due again until marked after this
  added_at         timestamptz not null default now(),
  synced_at        timestamptz not null default now()
);

create table if not exists episodes (
  id       integer primary key,                      -- TVmaze episode id
  show_id  integer not null references shows(id) on delete cascade,
  season   integer not null,
  number   integer not null,
  name     text not null,
  airdate  date,
  runtime  smallint,
  image    text,
  summary  text
);
create index if not exists episodes_show_order on episodes (show_id, season, number);
create index if not exists episodes_airdate on episodes (airdate);

-- One row per viewing. Watching an episode twice is two rows, so its time counts twice.
create table if not exists watches (
  id         bigint generated always as identity primary key,
  episode_id integer not null references episodes(id), -- no cascade: a refresh must never delete history
  watched_on date,                                   -- null means "I don't remember when"
  batch      uuid not null,                          -- one tap in the app is one batch, so it can be undone or retried safely
  created_at timestamptz not null default now(),
  unique (episode_id, batch)
);
create index if not exists watches_batch on watches (batch);
create index if not exists watches_watched_on on watches (watched_on);

-- Every viewing with its length and whether it was the 1st, 2nd, 3rd... time.
create or replace view watch_log as
select w.id,
       w.episode_id,
       e.show_id,
       w.watched_on,
       coalesce(s.minutes_override, e.runtime, s.average_runtime, 0)::int as minutes,
       row_number() over (partition by w.episode_id order by w.watched_on nulls first, w.id) > 1 as is_rewatch
from watches w
join episodes e on e.id = w.episode_id
join shows s on s.id = e.show_id;
