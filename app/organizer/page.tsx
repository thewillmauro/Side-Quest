"use client";
import { useEffect, useState } from "react";
import { ghUrl, ordinal, usd, type EventPrize, type Quest, type Sponsor } from "@/lib/supabase";

type Data = { sponsors: Sponsor[]; quests: Quest[]; prizes: EventPrize[] };
type PrizeRow = { amount: string; sponsor_id: string };
type SponsorRow = { id?: string; name: string; emoji: string; color: string; github: string; wants: string };
type QuestRow = { id?: string; sponsor_id: string; title: string; detail: string; points: string; bounty: string };

const field = "w-full rounded-xl border-2 border-line bg-night px-3 py-2 focus:border-mint focus:outline-none";
const dollars = (c: number) => String(c / 100);
const toSponsorRow = (s: Sponsor): SponsorRow => ({ id: s.id, name: s.name, emoji: s.emoji, color: s.color, github: s.github ?? "", wants: s.wants ?? "" });
const toQuestRow = (q: Quest): QuestRow => ({ id: q.id, sponsor_id: q.sponsor_id, title: q.title, detail: q.detail ?? "", points: String(q.points), bounty: dollars(q.bounty_cents) });

export default function Organizer() {
  const [pin, setPin] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"prizes" | "sponsors" | "problems">("prizes");
  const [prizes, setPrizes] = useState<PrizeRow[]>([]);
  const [sponsors, setSponsors] = useState<SponsorRow[]>([]);
  const [quests, setQuests] = useState<QuestRow[]>([]);

  function apply(d: Data) {
    setData(d);
    setPrizes(d.prizes.map((p) => ({ amount: dollars(p.amount_cents), sponsor_id: p.sponsor_id ?? "" })));
    setSponsors(d.sponsors.map(toSponsorRow));
    setQuests(d.quests.map(toQuestRow));
  }

  async function load(p = pin) {
    const r = await fetch(`/api/organizer?pin=${encodeURIComponent(p)}`);
    const j = await r.json();
    if (!r.ok) { setErr(j.error); return; }
    setErr(""); apply(j);
    try { sessionStorage.setItem("sq-organizer", p); } catch {}
  }

  useEffect(() => {
    try { const p = sessionStorage.getItem("sq-organizer"); if (p) { setPin(p); load(p); } } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(action: string, body: object, ok: string) {
    setNote("");
    const r = await fetch("/api/organizer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin, action, data: body }) });
    const j = await r.json();
    if (!r.ok) { setNote(`⚠️ ${j.error}`); return; }
    apply(j); setNote(`✓ ${ok}`);
  }

  if (!data) return (
    <main className="mx-auto max-w-md px-6 py-10">
      <h1 className="pixel glow text-2xl leading-snug text-mint">ORGANIZER<br />SETUP</h1>
      <p className="mt-3 text-ink/70">Set the grand prizes, sponsors, their GitHub accounts and their problems.</p>
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="mt-8 flex gap-2">
        <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Organizer PIN" inputMode="numeric" type="password"
          className="w-full rounded-2xl border-2 border-line bg-panel px-4 py-3 text-lg focus:border-mint focus:outline-none" />
        <button className="btn bg-mint px-5 font-bold text-night">Enter</button>
      </form>
      {err && <p className="mt-3 text-pink">{err}</p>}
    </main>
  );

  const sName = new Map(data.sponsors.map((s) => [s.id, s]));
  const total = prizes.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const setP = (i: number, v: Partial<PrizeRow>) => setPrizes((xs) => xs.map((x, j) => (j === i ? { ...x, ...v } : x)));
  const setS = (i: number, v: Partial<SponsorRow>) => setSponsors((xs) => xs.map((x, j) => (j === i ? { ...x, ...v } : x)));
  const setQ = (i: number, v: Partial<QuestRow>) => setQuests((xs) => xs.map((x, j) => (j === i ? { ...x, ...v } : x)));

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <h1 className="pixel glow text-2xl text-mint">ORGANIZER SETUP</h1>
      <p className="mt-2 text-ink/60">{data.sponsors.length} sponsors · {data.quests.length} problems · {usd(Math.round(total * 100))} in grand prizes</p>

      <div className="mt-6 flex gap-2">
        {([["prizes", "🏆 Grand prizes"], ["sponsors", `Sponsors (${data.sponsors.length})`], ["problems", `Problems (${data.quests.length})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); setNote(""); }} className={`btn flex-1 py-3 font-bold ${tab === k ? "bg-mint text-night" : "bg-panel text-ink"}`}>{l}</button>
        ))}
      </div>
      {note && <p className={`mt-4 font-bold ${note.startsWith("✓") ? "text-mint" : "text-pink"}`}>{note}</p>}

      {tab === "prizes" && (
        <section className="mt-6 flex flex-col gap-3">
          <p className="text-ink/70">The builders with the most points at the end win these. Link each prize to the company putting it up.</p>
          {prizes.map((p, i) => {
            const s = sName.get(p.sponsor_id);
            return (
              <div key={i} className="card flex flex-wrap items-center gap-3 p-4" style={i === 0 ? { borderColor: "#ffcc4d" } : undefined}>
                <span className="pixel w-14 text-sm text-gold">{ordinal(i + 1)}</span>
                <label className="flex items-center gap-1 text-lg font-bold">$
                  <input value={p.amount} onChange={(e) => setP(i, { amount: e.target.value })} inputMode="decimal" className={`${field} w-32`} />
                </label>
                <select value={p.sponsor_id} onChange={(e) => setP(i, { sponsor_id: e.target.value })} className={`${field} w-auto min-w-[11rem] flex-1`}>
                  <option value="">No sponsor (event-funded)</option>
                  {data.sponsors.map((x) => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}
                </select>
                {s?.github
                  ? <a href={ghUrl(s.github)!} target="_blank" rel="noreferrer" className="text-sm text-mint underline">github.com/{s.github}</a>
                  : s && <span className="text-sm text-gold">No GitHub on {s.name} yet</span>}
                <button onClick={() => setPrizes((xs) => xs.filter((_, j) => j !== i))} className="text-sm text-pink underline">Remove</button>
              </div>
            );
          })}
          <div className="flex gap-2">
            {prizes.length < 10 && <button onClick={() => setPrizes((xs) => [...xs, { amount: "0", sponsor_id: "" }])} className="btn flex-1 bg-panel py-3 font-bold">+ Add a place</button>}
            <button onClick={() => send("prizes.save", { prizes: prizes.map((p) => ({ amount: Number(p.amount) || 0, sponsor_id: p.sponsor_id })) }, "Prizes saved")}
              className="btn flex-1 bg-gold py-3 font-bold text-night">Save prizes</button>
          </div>
        </section>
      )}

      {tab === "sponsors" && (
        <section className="mt-6 flex flex-col gap-4">
          {sponsors.map((s, i) => (
            <div key={s.id ?? `new-${i}`} className="card flex flex-col gap-2 p-4" style={{ borderColor: s.color }}>
              <div className="flex gap-2">
                <input value={s.emoji} onChange={(e) => setS(i, { emoji: e.target.value })} className={`${field} w-16 text-center`} aria-label="Emoji" />
                <input value={s.name} onChange={(e) => setS(i, { name: e.target.value })} placeholder="Company name" className={`${field} flex-1 font-bold`} />
                <input type="color" value={s.color} onChange={(e) => setS(i, { color: e.target.value })} className="h-11 w-12 rounded-xl border-2 border-line bg-night" aria-label="Color" />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink/70">
                <span className="shrink-0">github.com/</span>
                <input value={s.github} onChange={(e) => setS(i, { github: e.target.value })} placeholder="their-org" autoCapitalize="none" className={field} />
              </label>
              <input value={s.wants} onChange={(e) => setS(i, { wants: e.target.value })} placeholder="Who they want to meet (helps the AI pick problems)" className={field} />
              <div className="flex gap-3">
                <button onClick={() => send("sponsor.save", s, `${s.name || "Sponsor"} saved`)} className="btn flex-1 bg-mint py-2 font-bold text-night">Save</button>
                {s.id
                  ? <button onClick={() => confirm(`Delete ${s.name} and all its problems and submissions?`) && send("sponsor.delete", { id: s.id }, `${s.name} deleted`)} className="text-sm text-pink underline">Delete</button>
                  : <button onClick={() => setSponsors((xs) => xs.filter((_, j) => j !== i))} className="text-sm underline">Cancel</button>}
              </div>
            </div>
          ))}
          <button onClick={() => setSponsors((xs) => [...xs, { name: "", emoji: "⭐", color: "#3ECF8E", github: "", wants: "" }])} className="btn bg-panel py-3 font-bold">+ Add sponsor</button>
        </section>
      )}

      {tab === "problems" && (
        <section className="mt-6 flex flex-col gap-4">
          {quests.map((q, i) => {
            const s = sName.get(q.sponsor_id);
            return (
              <div key={q.id ?? `new-${i}`} className="card flex flex-col gap-2 p-4" style={s ? { borderColor: s.color } : undefined}>
                <select value={q.sponsor_id} onChange={(e) => setQ(i, { sponsor_id: e.target.value })} className={field}>
                  <option value="">Pick a sponsor…</option>
                  {data.sponsors.map((x) => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}
                </select>
                <input value={q.title} onChange={(e) => setQ(i, { title: e.target.value })} placeholder="Problem title" className={`${field} font-bold`} />
                <textarea value={q.detail} onChange={(e) => setQ(i, { detail: e.target.value })} placeholder="What should builders send?" rows={2} className={field} />
                <div className="flex gap-2">
                  <label className="flex flex-1 items-center gap-2 text-sm text-ink/70">Points<input value={q.points} onChange={(e) => setQ(i, { points: e.target.value })} inputMode="numeric" className={field} /></label>
                  <label className="flex flex-1 items-center gap-2 text-sm text-ink/70">Cash $<input value={q.bounty} onChange={(e) => setQ(i, { bounty: e.target.value })} inputMode="decimal" className={field} /></label>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => send("quest.save", q, "Problem saved")} className="btn flex-1 bg-mint py-2 font-bold text-night">Save</button>
                  {q.id
                    ? <button onClick={() => confirm(`Delete "${q.title}" and its submissions?`) && send("quest.delete", { id: q.id }, "Problem deleted")} className="text-sm text-pink underline">Delete</button>
                    : <button onClick={() => setQuests((xs) => xs.filter((_, j) => j !== i))} className="text-sm underline">Cancel</button>}
                </div>
              </div>
            );
          })}
          <button onClick={() => setQuests((xs) => [...xs, { sponsor_id: "", title: "", detail: "", points: "50", bounty: "0" }])} className="btn bg-panel py-3 font-bold">+ Add problem</button>
        </section>
      )}
    </main>
  );
}
