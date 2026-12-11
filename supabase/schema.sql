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
