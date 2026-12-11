"use client";
import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { supabase, usd, type Sponsor } from "@/lib/supabase";

type Sub = { id: string; status: string; answer: string; at: string; quest: string; points: number; name: string; building: string; need: string; avatar_url: string | null; luma_url: string | null; opt_in: boolean };
type Find = { name: string; building: string; avatar_url: string | null; quest: string; why: string | null };
type Data = { sponsor: Sponsor; quests: { id: string; title: string; points: number; bounty_cents: number; funded: boolean }[]; submissions: Sub[]; toFind: Find[] };

const Linkish = ({ text }: { text: string }) => (
  <>{text.split(/(https?:\/\/\S+)/g).map((t, i) => /^https?:\/\//.test(t)
    ? <a key={i} href={t} target="_blank" rel="noreferrer" className="break-all text-mint underline">{t}</a> : <span key={i}>{t}</span>)}</>
);

export default function SponsorPage() {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [slug, setSlug] = useState("");
  const [pin, setPin] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"review" | "prizes" | "find" | "leads">("review");

  useEffect(() => { supabase.from("sponsors").select("*").then(({ data }) => setSponsors((data ?? []) as Sponsor[])); }, []);
  // Stay signed in (e.g. coming back from Stripe Checkout)
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("sq-sponsor") ?? "null");
      if (saved) { setSlug(saved.s); setPin(saved.p); load(saved.s, saved.p); }
      if (new URLSearchParams(window.location.search).get("funded")) setTab("prizes");
    } catch {}
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function fund(questId: string) {
    const r = await fetch("/api/fund", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin, slug, questId }) });
    const j = await r.json();
    if (j.url) { window.location.href = j.url; return; }
    if (!r.ok) alert(j.error);
    load();
  }

  const load = useCallback(async (s = slug, p = pin) => {
    const r = await fetch(`/api/sponsor?slug=${s}&pin=${encodeURIComponent(p)}`);
    const j = await r.json();
    if (!r.ok) { setErr(j.error); return false; }
    setErr(""); setData(j);
    try { sessionStorage.setItem("sq-sponsor", JSON.stringify({ s, p })); } catch {}
    return true;
  }, [slug, pin]);

  useEffect(() => {
    if (!data) return;
    const ch = supabase.channel("sponsor")
      .on("postgres_changes", { event: "*", schema: "public", table: "completions" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "picks" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [data?.sponsor.id, load]); // eslint-disable-line react-hooks/exhaustive-deps

  async function award(id: string) {
    await fetch("/api/award", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin, completionId: id, slug }) });
    load();
  }

  function csv() {
    if (!data) return;
    const rows = data.submissions.filter((s) => s.opt_in);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const out = ["name,building,need,problem,status,answer,luma", ...rows.map((s) => [s.name, s.building, s.need, s.quest, s.status, s.answer, s.luma_url].map(esc).join(","))].join("\n");
    navigator.clipboard.writeText(out);
    alert(`Copied ${rows.length} leads as CSV`);
  }

  if (!data) return (
    <main className="mx-auto max-w-md px-6 py-10">
      <h1 className="pixel glow text-2xl leading-snug text-mint">SPONSOR<br />HQ</h1>
      <p className="mt-3 text-ink/70">Review solutions, find the right builders, and leave with warm leads.</p>
      <div className="mt-8 grid grid-cols-3 gap-3">
        {sponsors.map((s) => (
          <button key={s.id} onClick={() => setSlug(s.slug)} className="card p-4 text-center" style={slug === s.slug ? { borderColor: s.color } : undefined}>
            <div className="text-3xl">{s.emoji}</div><div className="mt-1 font-bold" style={{ color: s.color }}>{s.name}</div>
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); load(); }} className="mt-6 flex gap-2">
        <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Sponsor PIN" inputMode="numeric"
          className="w-full rounded-2xl border-2 border-line bg-panel px-4 py-3 text-lg focus:border-mint focus:outline-none" />
        <button disabled={!slug} className="btn bg-mint px-5 font-bold text-night disabled:opacity-50">Enter</button>
      </form>
      {err && <p className="mt-3 text-pink">{err}</p>}
    </main>
  );

  const { sponsor, submissions, toFind, quests } = data;
  const pending = submissions.filter((s) => s.status !== "won");
  const won = submissions.filter((s) => s.status === "won");
  const leads = submissions.filter((s) => s.opt_in);

  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <div className="flex items-center gap-3">
        <span className="text-4xl">{sponsor.emoji}</span>
        <div>
          <h1 className="text-3xl font-bold" style={{ color: sponsor.color }}>{sponsor.name} HQ</h1>
          <p className="text-ink/60">{quests.length} problems · {submissions.length} solutions · {won.length} solved · {usd(quests.filter((q) => q.funded).reduce((a, q) => a + q.bounty_cents, 0))} funded</p>
        </div>
      </div>

      <div className="mt-6 flex gap-2">
        {([["review", `Review (${pending.length})`], ["prizes", "💰 Prizes"], ["find", `Find (${toFind.length})`], ["leads", `Leads (${leads.length})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`btn flex-1 py-3 font-bold ${tab === k ? "bg-mint text-night" : "bg-panel text-ink"}`}>{l}</button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-4">
        <AnimatePresence mode="popLayout">
          {tab === "review" && [...pending, ...won].map((s) => (
            <motion.div key={s.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="card p-4" style={s.status === "won" ? { borderColor: "#ffcc4d" } : undefined}>
              <div className="flex items-center gap-3">
                {s.avatar_url ? <img src={s.avatar_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="text-2xl">🧑‍💻</span>}
                <div className="min-w-0 flex-1"><p className="font-bold">{s.name}</p><p className="truncate text-sm text-ink/50">{s.building}</p></div>
                <span className="pixel text-[10px] text-gold">+{s.points}</span>
              </div>
              <p className="mt-3 text-sm font-bold" style={{ color: sponsor.color }}>{s.quest}</p>
              <p className="mt-1 whitespace-pre-wrap rounded-xl bg-night/60 p-3"><Linkish text={s.answer} /></p>
              {s.status === "won"
                ? <p className="mt-3 font-bold text-gold">🏆 Awarded</p>
                : <button onClick={() => award(s.id)} className="btn mt-3 w-full bg-gold py-3 font-bold text-night">🏆 Award +{s.points}</button>}
            </motion.div>
          ))}
          {tab === "review" && submissions.length === 0 && <p className="text-ink/60">No solutions yet. Check the &quot;Go find&quot; tab for builders the AI thinks can solve your problems.</p>}

          {tab === "prizes" && quests.map((q) => (
            <motion.div key={q.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card p-4" style={q.funded ? { borderColor: "#85bb65" } : undefined}>
              <div className="flex items-center gap-3">
                <p className="flex-1 text-lg font-bold">{q.title}</p>
                <span className="pixel text-sm text-[#9fd67f]">{usd(q.bounty_cents)}</span>
              </div>
              {q.funded
                ? <p className="mt-2 font-bold text-[#9fd67f]">💰 Funded. Winners can claim it instantly.</p>
                : <button onClick={() => fund(q.id)} className="btn mt-3 w-full bg-[#635bff] py-3 font-bold text-white">Fund {usd(q.bounty_cents)} prize with Stripe</button>}
            </motion.div>
          ))}

          {tab === "find" && toFind.map((f, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card p-4">
              <div className="flex items-center gap-3">
                {f.avatar_url ? <img src={f.avatar_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="text-2xl">🧑‍💻</span>}
                <div className="min-w-0"><p className="font-bold">{f.name}</p><p className="truncate text-sm text-ink/50">{f.building}</p></div>
              </div>
              <p className="mt-2 text-sm"><span style={{ color: sponsor.color }}>{f.quest}</span>{f.why && <> · 🎯 {f.why}</>}</p>
            </motion.div>
          ))}

          {tab === "leads" && <>
            <button onClick={csv} className="btn bg-ink py-3 font-bold text-night">Copy leads as CSV</button>
            {leads.map((s) => (
              <motion.div key={s.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card flex items-center gap-3 p-4">
                {s.avatar_url ? <img src={s.avatar_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="text-2xl">🧑‍💻</span>}
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{s.name} {s.status === "won" && "🏆"}</p>
                  {(s.building || s.need) && <p className="truncate text-sm text-ink/60">{[s.building && `Building ${s.building}`, s.need && `needs ${s.need}`].filter(Boolean).join(" · ")}</p>}
                </div>
                {s.luma_url && <a href={s.luma_url} target="_blank" rel="noreferrer" className="text-sm font-bold text-mint underline">Luma ↗</a>}
              </motion.div>
            ))}
          </>}
        </AnimatePresence>
      </div>
    </main>
  );
}
