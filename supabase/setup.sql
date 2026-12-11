-- Side Quest schema + seed. Paste into Supabase > SQL Editor and run. Safe to re-run.

create table if not exists sponsors (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  color text not null default '#3ECF8E',
  emoji text not null default '⭐',
  wants text -- who this sponsor wants to meet (used by AI)
);

create table if not exists quests (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid references sponsors on delete cascade,
  title text not null,
  detail text,
  points int not null default 25,
  created_at timestamptz default now()
);

create table if not exists profiles (
  id uuid primary key, -- = auth user id for real players; random for demo players
  name text not null,
  building text not null,
  need text not null,
  avatar_url text,
  is_demo boolean not null default false,
  luma_url text,
  opt_in boolean default true,
  created_at timestamptz default now()
);

create table if not exists picks (
  profile_id uuid references profiles on delete cascade,
  quest_id uuid references quests on delete cascade,
  reason text,
  primary key (profile_id, quest_id)
);

-- A submission is an attempt at a sponsor's problem. Sponsor sets status to 'won'.
create table if not exists completions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references profiles on delete cascade,
  quest_id uuid references quests on delete cascade,
  answer text not null default '',
  status text not null default 'submitted', -- submitted | won
  created_at timestamptz default now(),
  awarded_at timestamptz,
  unique (profile_id, quest_id)
);

alter table sponsors enable row level security;
alter table quests enable row level security;
alter table profiles enable row level security;
alter table picks enable row level security;
alter table completions enable row level security;

do $$ begin
  create policy "read sponsors" on sponsors for select using (true);
  create policy "read quests" on quests for select using (true);
  create policy "read profiles" on profiles for select using (true);
  create policy "insert self" on profiles for insert with check (auth.uid() = id);
  create policy "update self" on profiles for update using (auth.uid() = id);
  create policy "read picks" on picks for select using (true);
  create policy "read completions" on completions for select using (true);
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table profiles, completions, quests;
exception when duplicate_object then null; end $$;

-- Seed sponsors (edit to match the real room)
insert into sponsors (slug, name, color, emoji, wants) values
  ('supabase', 'Supabase', '#3ECF8E', '⚡', 'Builders using Postgres, auth, realtime, storage or vectors'),
  ('vercel',   'Vercel',   '#FFFFFF', '▲', 'Builders shipping Next.js apps, AI apps, or anything that needs deploying'),
  ('codex',    'Codex',    '#7C9CFF', '🤖', 'Builders coding with AI agents')
on conflict (slug) do nothing;

-- Seed problems (replace with the sponsors' real ones)
insert into quests (sponsor_id, title, detail, points)
select s.id, v.title, v.detail, v.points
from (values
  ('supabase', 'Fix our most confusing doc',      'Find the step in the Realtime or Auth docs that tripped you up. Send the page and your rewrite.', 40),
  ('supabase', 'Smallest RLS demo that teaches',  'Build the tiniest app that makes Row Level Security click for a beginner. Send the link.', 75),
  ('vercel',   'One-click template',              'Turn what you built tonight into a Deploy button template. Send the repo.', 60),
  ('vercel',   'Why did your deploy fail?',       'Hit a deploy error tonight? Send the error and what fixed it, so they can improve the message.', 30),
  ('codex',    'The prompt that saved you',       'Share the prompt that fixed your hardest bug tonight, and what it fixed.', 30),
  ('codex',    'Where did the agent get stuck?',  'Show a task the agent could not finish, and what it would have needed.', 50)
) as v(slug, title, detail, points)
join sponsors s on s.slug = v.slug
where not exists (select 1 from quests);

do $$ begin
  alter publication supabase_realtime add table picks;
exception when duplicate_object then null; end $$;

-- If you ran an older version: add the submission columns
alter table completions add column if not exists answer text not null default '';
alter table completions add column if not exists status text not null default 'submitted';
alter table completions add column if not exists awarded_at timestamptz;

-- 💰 Prize money (Stripe). Safe to re-run.
alter table quests add column if not exists bounty_cents int not null default 0;
alter table quests add column if not exists funded boolean not null default false;
alter table completions add column if not exists paid_out boolean not null default false;
alter table completions add column if not exists transfer_id text;
alter table profiles add column if not exists stripe_account text;
update quests set bounty_cents = points * 200 where bounty_cents = 0; -- e.g. 50 pts = $100

alter table profiles add column if not exists is_demo boolean not null default false;
alter table profiles drop constraint if exists profiles_id_fkey; -- lets demo players exist without logins

-- 🏆 Grand prizes for the top of the leaderboard + each sponsor's GitHub. Safe to re-run.
-- The organizer edits all of this at /organizer.

alter table sponsors add column if not exists github text; -- GitHub org or user, e.g. "supabase"

create table if not exists event_prizes (
  place int primary key check (place between 1 and 10), -- 1 = most points
  amount_cents int not null default 0,
  sponsor_id uuid references sponsors on delete set null -- company putting up this prize (optional)
);

alter table event_prizes enable row level security;
do $$ begin
  create policy "read event_prizes" on event_prizes for select using (true);
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table event_prizes, sponsors;
exception when duplicate_object then null; end $$;

-- Sample: GitHub for the seeded sponsors, and $10k / $5k / $2.5k for the top 3
update sponsors set github = v.gh from (values
  ('supabase', 'supabase'), ('vercel', 'vercel'), ('codex', 'openai'),
  ('parcelbird', 'parcelbird-demo'), ('fernleaf', 'fernleaf-health-demo'),
  ('tidewater', 'tidewater-bank-demo'), ('kiln', 'kiln-games-demo')
) as v(slug, gh) where sponsors.slug = v.slug and sponsors.github is null;

insert into event_prizes (place, amount_cents, sponsor_id)
select v.place, v.cents, (select id from sponsors where slug = v.slug)
from (values (1, 1000000, 'supabase'), (2, 500000, 'vercel'), (3, 250000, 'codex')) as v(place, cents, slug)
where not exists (select 1 from event_prizes);

-- ===== DEMO DATA =====
-- Demo data: fictional sponsors, problems, players and activity.
-- Run AFTER schema.sql. Remove it anytime from /live (press R) or:
--   delete from profiles where is_demo; update quests set funded = false;

insert into sponsors (slug, name, color, emoji, wants) values
  ('parcelbird', 'Parcelbird',     '#FF9F43', '📦', 'Builders doing logistics, maps, routing or ops automation'),
  ('fernleaf',   'Fernleaf Health','#7BED9F', '🌿', 'Builders working on health, wellness, scheduling or patient tools'),
  ('tidewater',  'Tidewater Bank', '#70A1FF', '🏦', 'Builders doing fintech, payments, budgeting or fraud detection'),
  ('kiln',       'Kiln Games',     '#FF6B81', '🎮', 'Builders making games, multiplayer, realtime or creative tools')
on conflict (slug) do nothing;

insert into quests (sponsor_id, title, detail, points, bounty_cents)
select s.id, v.title, v.detail, v.points, v.bounty
from (values
  ('parcelbird', 'Predict late deliveries',        'Given a delivery CSV, flag which packages will be late and explain why.', 75, 25000),
  ('parcelbird', 'Driver check-in in 1 tap',       'Prototype the fastest possible driver check-in screen.', 40, 10000),
  ('fernleaf',   'Kill the no-show',               'Design a reminder flow that gets patients to show up. Send a prototype.', 60, 20000),
  ('fernleaf',   'Plain-English lab results',      'Turn a lab report into something a patient understands in 10 seconds.', 50, 15000),
  ('tidewater',  'Spot the weird transaction',     'Build a tiny fraud flagger on our sample transactions. Show the hits.', 75, 30000),
  ('tidewater',  'Budget in one screen',           'Show a month of spending in one screen a first-time saver gets.', 40, 10000),
  ('kiln',       'Live lobby in 60 minutes',       'Ship a realtime multiplayer lobby (Supabase Realtime counts double in our hearts).', 60, 20000),
  ('kiln',       'Make our trailer page pop',      'Redesign a game landing page so people hit Wishlist. Send the link.', 30, 5000)
) as v(slug, title, detail, points, bounty)
join sponsors s on s.slug = v.slug
where not exists (select 1 from quests q where q.title = v.title);

-- Some prizes are already funded so the pool isn't empty
update quests set funded = true where title in
  ('Predict late deliveries', 'Spot the weird transaction', 'Smallest RLS demo that teaches', 'One-click template', 'Live lobby in 60 minutes');

-- Demo players (pixel-art avatars)
insert into profiles (id, name, building, need, avatar_url, opt_in, is_demo)
select gen_random_uuid(), v.name, v.building, v.need,
       'https://api.dicebear.com/9.x/pixel-art/svg?seed=' || replace(v.name, ' ', '-'), true, true
from (values
  ('Maya Chen',      'an AI copilot for dispatchers',           'routing data and a logistics mentor'),
  ('Dev Patel',      'a Postgres-backed habit tracker',         'help with Row Level Security'),
  ('Sofia Reyes',    'a multiplayer trivia game',               'realtime tips and playtesters'),
  ('Marcus Johnson', 'fraud alerts for small businesses',       'real transaction data'),
  ('Aisha Bello',    'a clinic scheduling assistant',           'healthcare design feedback'),
  ('Leo Kim',        'a one-click Next.js SaaS starter',        'deploy tricks and distribution'),
  ('Priya Nair',     'an agent that writes tests',              'harder bugs to point it at'),
  ('Jonah Weiss',    'a budgeting app for freelancers',         'fintech advice'),
  ('Camila Torres',  'a map of NYC food trucks',                'live location updates'),
  ('Ethan Brooks',   'an LLM eval dashboard',                   'teams to try it')
) as v(name, building, need)
where not exists (select 1 from profiles where is_demo);

-- AI-style picks for demo players: 3 quests each
insert into picks (profile_id, quest_id, reason)
select p.id, q.id, 'Your work on ' || p.building || ' is exactly what ' || s.name || ' needs here.'
from profiles p
cross join lateral (
  select q.* from quests q order by md5(p.id::text || q.id::text) limit 3
) q
join sponsors s on s.id = q.sponsor_id
where p.is_demo
on conflict do nothing;

-- Activity: submissions, a few wins, one payout
insert into completions (profile_id, quest_id, answer, status, awarded_at, paid_out, created_at)
select pk.profile_id, pk.quest_id,
       'https://github.com/demo/' || lower(replace(p.name, ' ', '-')) || ' · built it tonight, demo in README',
       case when row_number() over (order by p.name) <= 4 then 'won' else 'submitted' end,
       case when row_number() over (order by p.name) <= 4 then now() - interval '5 minutes' end,
       row_number() over (order by p.name) = 1,
       now() - (row_number() over (order by p.name)) * interval '2 minutes'
from (select distinct on (profile_id) profile_id, quest_id from picks order by profile_id, quest_id) pk
join profiles p on p.id = pk.profile_id
where p.is_demo
  and (select count(*) from profiles where is_demo) > 0
  and not exists (select 1 from completions c join profiles x on x.id = c.profile_id where x.is_demo)
limit 7;

-- Sample GitHub accounts for the demo sponsors (fictional)
update sponsors set github = v.gh from (values
  ('parcelbird', 'parcelbird-demo'), ('fernleaf', 'fernleaf-health-demo'),
  ('tidewater', 'tidewater-bank-demo'), ('kiln', 'kiln-games-demo')
) as v(slug, gh) where sponsors.slug = v.slug and sponsors.github is null;
