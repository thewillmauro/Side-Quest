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
