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
