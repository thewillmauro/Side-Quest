import { NextResponse } from "next/server";
import { admin } from "@/lib/admin";

// Organizer backend: grand prizes, sponsors (with GitHub) and their problems.
const PIN = () => process.env.ORGANIZER_PIN || process.env.SPONSOR_PIN || "1234";
const deny = () => NextResponse.json({ error: "Wrong organizer PIN" }, { status: 401 });

// Accepts "supabase", "@supabase" or "https://github.com/supabase" → "supabase"
function github(v: unknown): string | null {
  const s = String(v ?? "").trim().replace(/^@/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/\/.*$/, "");
  return /^[A-Za-z0-9-]{1,39}$/.test(s) ? s : null;
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sponsor";
const cents = (v: unknown) => Math.max(0, Math.round(Number(v) * 100) || 0);

async function snapshot() {
  const [{ data: sponsors }, { data: quests }, { data: prizes }] = await Promise.all([
    admin.from("sponsors").select("*").order("name"),
    admin.from("quests").select("*").order("points", { ascending: false }),
    admin.from("event_prizes").select("*").order("place"),
  ]);
  return { sponsors: sponsors ?? [], quests: quests ?? [], prizes: prizes ?? [] };
}

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("pin") !== PIN()) return deny();
  return NextResponse.json(await snapshot());
}

export async function POST(req: Request) {
  const { pin, action, data: d = {} } = await req.json();
  if (pin !== PIN()) return deny();
  let error: { message: string } | null = null;

  if (action === "prizes.save") {
    // Replace the whole prize table: [{ place, amount (dollars), sponsor_id }]
    const rows = (d.prizes as { amount: number; sponsor_id: string | null }[] ?? []).slice(0, 10)
      .map((p, i) => ({ place: i + 1, amount_cents: cents(p.amount), sponsor_id: p.sponsor_id || null }));
    ({ error } = await admin.from("event_prizes").delete().gte("place", 1));
    if (!error && rows.length) ({ error } = await admin.from("event_prizes").insert(rows));
  } else if (action === "sponsor.save") {
    const name = String(d.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Sponsor needs a name" }, { status: 400 });
    if (d.github && !github(d.github)) return NextResponse.json({ error: "That doesn't look like a GitHub account" }, { status: 400 });
    const row = { name, emoji: String(d.emoji || "⭐").slice(0, 8), color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : "#3ECF8E",
      wants: String(d.wants ?? "").trim() || null, github: github(d.github) };
    ({ error } = d.id
      ? await admin.from("sponsors").update(row).eq("id", d.id)
      : await admin.from("sponsors").insert({ ...row, slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}` }));
  } else if (action === "sponsor.delete") {
    ({ error } = await admin.from("sponsors").delete().eq("id", d.id));
  } else if (action === "quest.save") {
    const title = String(d.title ?? "").trim();
    if (!title || !d.sponsor_id) return NextResponse.json({ error: "Problem needs a sponsor and a title" }, { status: 400 });
    const row = { sponsor_id: d.sponsor_id, title, detail: String(d.detail ?? "").trim() || null,
      points: Math.max(0, Math.round(Number(d.points)) || 0), bounty_cents: cents(d.bounty) };
    ({ error } = d.id ? await admin.from("quests").update(row).eq("id", d.id) : await admin.from("quests").insert(row));
  } else if (action === "quest.delete") {
    ({ error } = await admin.from("quests").delete().eq("id", d.id));
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(await snapshot());
}
