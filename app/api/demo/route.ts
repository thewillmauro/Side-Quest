import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";

// Demo simulator for the projector. Only touches demo players (is_demo = true).
const NAMES = [
  ["Nina Alvarez", "a voice notes app for nurses", "healthcare feedback"],
  ["Omar Haddad", "a realtime chess variant", "multiplayer infra advice"],
  ["Grace Liu", "an invoice chaser for freelancers", "payments know-how"],
  ["Sam Okafor", "route optimization for bike couriers", "real delivery data"],
  ["Hana Sato", "a fraud model for marketplaces", "labeled transactions"],
  ["Ravi Shah", "a Supabase admin panel generator", "people to try it"],
  ["Zoe Martin", "a pixel art party game", "playtesters"],
  ["Tom Becker", "symptom triage with an LLM", "clinical advice"],
  ["Lena Park", "AI agents that refactor CSS", "harder codebases"],
  ["Diego Silva", "a savings goal tracker", "fintech mentors"],
];
const avatar = (n: string) => `https://api.dicebear.com/9.x/pixel-art/svg?seed=${encodeURIComponent(n.replace(/ /g, "-"))}`;
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

async function join() {
  const { data: existing } = await admin.from("profiles").select("name").eq("is_demo", true);
  const used = new Set((existing ?? []).map((p) => p.name));
  const free = NAMES.filter(([n]) => !used.has(n));
  if (!free.length) return null;
  const [name, building, need] = pick(free);
  const id = crypto.randomUUID();
  await admin.from("profiles").insert({ id, name, building, need, avatar_url: avatar(name), opt_in: true, is_demo: true });
  const { data: qs } = await admin.from("quests").select("id,sponsors(name)");
  const chosen = [...(qs ?? [])].sort(() => Math.random() - 0.5).slice(0, 3);
  await admin.from("picks").insert(chosen.map((q) => ({ profile_id: id, quest_id: q.id,
    reason: `Your work on ${building} is exactly what ${(q as unknown as { sponsors: { name: string } }).sponsors?.name} needs.` })));
  return `join ${name}`;
}

async function submit() {
  const { data: picks } = await admin.from("picks").select("profile_id,quest_id,profiles!inner(name,is_demo)").eq("profiles.is_demo", true);
  const { data: subs } = await admin.from("completions").select("profile_id,quest_id");
  const done = new Set((subs ?? []).map((s) => `${s.profile_id}:${s.quest_id}`));
  const open = (picks ?? []).filter((p) => !done.has(`${p.profile_id}:${p.quest_id}`));
  if (!open.length) return null;
  const p = pick(open);
  const name = (p as unknown as { profiles: { name: string } }).profiles.name;
  await admin.from("completions").insert({ profile_id: p.profile_id, quest_id: p.quest_id,
    answer: `https://github.com/demo/${name.toLowerCase().replace(/ /g, "-")} · prototype + 60s Loom in README` });
  return `submit ${name}`;
}

async function award() {
  const { data } = await admin.from("completions").select("id,profiles!inner(is_demo)").eq("status", "submitted").eq("profiles.is_demo", true);
  if (!data?.length) return null;
  const c = pick(data);
  await admin.from("completions").update({ status: "won", awarded_at: new Date().toISOString() }).eq("id", c.id);
  return "award";
}

async function fund() {
  const { data } = await admin.from("quests").select("id").eq("funded", false).gt("bounty_cents", 0);
  if (!data?.length) return null;
  await admin.from("quests").update({ funded: true }).eq("id", pick(data).id);
  return "fund";
}

async function payout() {
  const { data } = await admin.from("completions").select("id,quests!inner(funded),profiles!inner(is_demo)")
    .eq("status", "won").eq("paid_out", false).eq("quests.funded", true).eq("profiles.is_demo", true);
  if (!data?.length) return null;
  await admin.from("completions").update({ paid_out: true }).eq("id", pick(data).id);
  return "payout";
}

export async function POST(req: Request) {
  const { pin, action } = await req.json();
  if ((process.env.SPONSOR_PIN || "1234") !== pin) return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });

  if (action === "reset") {
    await admin.from("profiles").delete().eq("is_demo", true);
    await admin.from("quests").update({ funded: false }).neq("bounty_cents", -1);
    return NextResponse.json({ did: "reset" });
  }

  // "auto": try actions in a weighted random order until one applies
  const steps: [() => Promise<string | null>, number][] = [[join, 25], [submit, 30], [award, 20], [fund, 10], [payout, 15]];
  const order: (() => Promise<string | null>)[] = [];
  const pool = steps.flatMap(([f, w]) => Array(w).fill(f));
  while (order.length < steps.length) { const f = pick(pool); if (!order.includes(f)) order.push(f); }
  for (const f of order) { const did = await f(); if (did) return NextResponse.json({ did }); }
  return NextResponse.json({ did: null });
}
