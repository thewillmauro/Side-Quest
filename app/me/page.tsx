"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import { ghUrl, ordinal, standings, usd, supabase, PROFILE_COLS, type Completion, type EventPrize, type Pick, type Profile, type Quest, type Sponsor } from "@/lib/supabase";

export default function Me() {
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [quests, setQuests] = useState<Quest[]>([]);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [done, setDone] = useState<Completion[]>([]);
  const [allDone, setAllDone] = useState<Completion[]>([]);
  const [prizes, setPrizes] = useState<EventPrize[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async (uid: string) => {
    const [{ data: s }, { data: q }, { data: p }, { data: c }, { data: e }] = await Promise.all([
      supabase.from("sponsors").select("*"),
      supabase.from("quests").select("*").order("points", { ascending: false }),
      supabase.from("picks").select("*").eq("profile_id", uid),
      supabase.from("completions").select("*"),
      supabase.from("event_prizes").select("*").order("place"),
    ]);
    setPrizes((e ?? []) as EventPrize[]);
    setSponsors((s ?? []) as Sponsor[]); setQuests((q ?? []) as Quest[]); setPicks((p ?? []) as Pick[]);
    setAllDone((c ?? []) as Completion[]); setDone(((c ?? []) as Completion[]).filter((x) => x.profile_id === uid));
  }, []);

  useEffect(() => {
    const ch = supabase.channel("me");
    (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id;
      if (!uid) return router.replace("/join");
      const { data: p } = await supabase.from("profiles").select(PROFILE_COLS).eq("id", uid).maybeSingle();
      if (!p) return router.replace("/join");
      setMe(p as Profile);
      await load(uid);
      ch.on("postgres_changes", { event: "*", schema: "public", table: "picks" }, () => load(uid))
        .on("postgres_changes", { event: "*", schema: "public", table: "event_prizes" }, () => load(uid))
        .on("postgres_changes", { event: "*", schema: "public", table: "completions" }, (p) => {
          const c = p.new as Completion;
          if (c?.profile_id === uid && c.status === "won" && p.eventType === "UPDATE")
            confetti({ particleCount: 200, spread: 120, origin: { y: 0.5 }, colors: ["#3ecf8e", "#ffcc4d", "#ff5c8a", "#ffffff"] });
          load(uid);
        })
        .subscribe();
    })();
    return () => { supabase.removeChannel(ch); };
  }, [load, router]);

  const sp = useMemo(() => new Map(sponsors.map((s) => [s.id, s])), [sponsors]);
  const qPts = useMemo(() => new Map(quests.map((q) => [q.id, q.points])), [quests]);
  const subBy = new Map(done.map((d) => [d.quest_id, d]));
  const reasons = new Map(picks.map((p) => [p.quest_id, p.reason]));
  const won = done.filter((d) => d.status === "won");
  const points = won.reduce((s, d) => s + (qPts.get(d.quest_id) ?? 0), 0);
  const board = useMemo(() => standings(allDone, qPts), [allDone, qPts]);
  const myIdx = board.findIndex((b) => b.id === me?.id);
  const rank = myIdx === -1 ? board.length + 1 : myIdx + 1;
  const myPrize = myIdx === -1 ? undefined : prizes[myIdx];
  const mine = quests.filter((q) => reasons.has(q.id));
  const rest = quests.filter((q) => !reasons.has(q.id));

  async function claim(c: Completion) {
    setMsg("");
    const { data } = await supabase.auth.getSession();
    const r = await fetch("/api/claim", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ completionId: c.id, token: data.session?.access_token }) });
    const j = await r.json();
    if (j.url) { window.location.href = j.url; return; } // Stripe onboarding
    if (!r.ok) { alert(j.error); return; }
    confetti({ particleCount: 250, spread: 140, origin: { y: 0.5 }, colors: ["#3ecf8e", "#85bb65", "#ffcc4d", "#ffffff"] });
    if (me) load(me.id);
  }

  // Back from Stripe onboarding: finish the payout automatically.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("claim");
    const c = done.find((d) => d.id === id && !d.paid_out);
    if (c) { window.history.replaceState(null, "", "/me"); claim(c); }
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(q: Quest) {
    setMsg("");
    const { data } = await supabase.auth.getSession();
    const r = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ questId: q.id, answer, token: data.session?.access_token }) });
    const j = await r.json();
    if (!r.ok) return setMsg(j.error);
    confetti({ particleCount: 70, spread: 70, origin: { y: 0.7 }, colors: ["#3ecf8e", "#ffffff"] });
    setOpen(null); setAnswer("");
    if (me) load(me.id);
  }

  // Plain function, not a component: a component defined in render remounts on every keystroke.
  const questCard = (q: Quest, picked?: boolean) => {
    const s = sp.get(q.sponsor_id); const sub = subBy.get(q.id); const isWon = sub?.status === "won";
    return (
      <motion.div key={q.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
        className="card p-4" style={isWon ? { borderColor: "#ffcc4d" } : picked ? { borderColor: s?.color } : undefined}>
        <div className="flex items-center gap-2 text-sm font-bold" style={{ color: s?.color }}>
          <span>{s?.emoji}</span><span>{s?.name}&apos;s problem</span>
          {s?.github && <a href={ghUrl(s.github)!} target="_blank" rel="noreferrer" className="text-xs font-normal text-ink/50 underline">github.com/{s.github}</a>}
          <span className="pixel ml-auto text-[10px] text-gold">+{q.points}</span>
        </div>
        <p className="mt-2 text-xl font-bold">{isWon && "🏆 "}{q.title}</p>
        {q.bounty_cents > 0 && (
          <p className={`mt-1 inline-block rounded-lg px-2 py-0.5 text-sm font-bold ${q.funded ? "bg-[#85bb65]/20 text-[#9fd67f]" : "bg-line text-ink/50"}`}>
            💰 {usd(q.bounty_cents)} {q.funded ? "cash prize" : "prize (not funded yet)"}
          </p>
        )}
        {q.detail && <p className="mt-1 text-ink/60">{q.detail}</p>}
        {picked && reasons.get(q.id) && <p className="mt-2 rounded-xl bg-night/60 p-3 text-sm">🎯 {reasons.get(q.id)}</p>}
        {isWon ? (
          <div className="mt-3">
            <p className="font-bold text-gold">Solved! {s?.name} awarded you +{q.points}</p>
            {q.bounty_cents > 0 && (sub?.paid_out
              ? <p className="mt-2 font-bold text-[#9fd67f]">💸 {usd(q.bounty_cents)} sent to your Stripe account</p>
              : q.funded
                ? <button onClick={() => claim(sub!)} className="btn mt-3 w-full bg-[#635bff] py-3 font-bold text-white">Claim {usd(q.bounty_cents)} with Stripe 💸</button>
                : <p className="mt-2 text-sm text-ink/50">Cash prize unlocks when {s?.name} funds it.</p>)}
          </div>
        ) : open === q.id ? (
          <div className="mt-3 flex flex-col gap-2">
            <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={3} autoFocus maxLength={1000}
              placeholder="Paste a link (repo, demo, doc) or explain your fix"
              className="w-full rounded-xl border-2 border-line bg-night px-3 py-3 focus:border-mint focus:outline-none" />
            <button onClick={() => submit(q)} className="btn bg-mint py-3 font-bold text-night">Send to {s?.name} ▶</button>
            {msg && <p className="text-sm text-pink">{msg}</p>}
          </div>
        ) : sub ? (
          <div className="mt-3 flex items-center gap-3">
            <p className="flex-1 text-sm text-mint">⏳ Sent. {s?.name} is reviewing. Go say hi to their team!</p>
            <button onClick={() => { setOpen(q.id); setAnswer(sub.answer); setMsg(""); }} className="text-sm underline">Edit</button>
          </div>
        ) : (
          <button onClick={() => { setOpen(q.id); setAnswer(""); setMsg(""); }} className="btn mt-3 w-full bg-ink py-3 font-bold text-night">
            I can solve this ▶
          </button>
        )}
      </motion.div>
    );
  };

  return (
    <main className="mx-auto max-w-md px-5 py-8">
      <div className="card flex items-center gap-4 p-4">
        {me?.avatar_url ? <img src={me.avatar_url} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <div className="text-4xl">🧑‍💻</div>}
        <div className="flex-1">
          <p className="text-lg font-bold">{me?.name ?? "…"}</p>
          <p className="text-sm text-ink/60">{won.length} solved · {done.length - won.length} in review · rank #{rank}</p>
        </div>
        <motion.p key={points} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="pixel shine text-xl">{points}</motion.p>
      </div>

      {prizes.length > 0 && (
        <div className="card mt-4 p-4" style={{ borderColor: "#ffcc4d" }}>
          <div className="flex items-baseline">
            <h2 className="pixel text-[10px] text-gold">GRAND PRIZES · MOST POINTS WINS</h2>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {prizes.map((pz) => {
              const ps = pz.sponsor_id ? sp.get(pz.sponsor_id) : undefined; const mineNow = pz.place === rank && points > 0;
              return (
                <div key={pz.place} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mineNow ? "bg-gold/20" : "bg-night/60"}`}>
                  <span className="pixel w-10 text-[10px] text-ink/60">{ordinal(pz.place)}</span>
                  <span className="pixel text-sm text-[#9fd67f]">{usd(pz.amount_cents)}</span>
                  <span className="ml-auto truncate text-right text-sm text-ink/60">
                    {ps ? <>{ps.emoji} {ps.name}{ps.github && <> · <a href={ghUrl(ps.github)!} target="_blank" rel="noreferrer" className="underline">github</a></>}</> : "Event prize"}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-sm font-bold">
            {myPrize && points > 0
              ? <span className="text-gold">You&apos;re in {ordinal(rank)}. Hold it to win {usd(myPrize.amount_cents)} 🏆</span>
              : points > 0
                ? <span className="text-ink/70">You&apos;re {ordinal(rank)}. {board[prizes.length - 1] ? `${board[prizes.length - 1].pts - points + 1} more points gets you into the money.` : "Solve one more to get into the money."}</span>
                : <span className="text-ink/70">Solve a problem below to get on the board.</span>}
          </p>
        </div>
      )}

      <h2 className="pixel mt-8 text-xs text-mint">PICKED FOR YOU</h2>
      <AnimatePresence>
        {mine.length === 0 && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 text-ink/60">
            <span className="float inline-block">🧭</span> Finding the problems you&apos;re best at…
          </motion.p>
        )}
      </AnimatePresence>
      <div className="mt-3 flex flex-col gap-4">{mine.map((q) => questCard(q, true))}</div>

      {rest.length > 0 && <>
        <h2 className="pixel mt-10 text-xs text-ink/50">MORE PROBLEMS</h2>
        <div className="mt-3 flex flex-col gap-4">{rest.map((q) => questCard(q))}</div>
      </>}
    </main>
  );
}
