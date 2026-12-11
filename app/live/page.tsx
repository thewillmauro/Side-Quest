"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import confetti from "canvas-confetti";
import { ordinal, standings, usd, supabase, PROFILE_COLS, type Completion, type EventPrize, type Profile, type Quest, type Sponsor } from "@/lib/supabase";
import { coin, horn, levelUp, say, unlockAudio } from "@/lib/sound";

const first = (n?: string) => (n ?? "Someone").split(" ")[0];
const FINAL_ROUND_SECONDS = 5 * 60;

function Avatar({ p, size = 44 }: { p?: Profile; size?: number }) {
  return p?.avatar_url
    ? <img src={p.avatar_url} alt="" style={{ width: size, height: size }} className="rounded-xl object-cover" />
    : <div style={{ width: size, height: size }} className="flex items-center justify-center rounded-xl bg-line text-lg font-bold">{p?.name?.[0] ?? "?"}</div>;
}

export default function Live() {
  const [people, setPeople] = useState<Profile[]>([]);
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [quests, setQuests] = useState<Quest[]>([]);
  const [subs, setSubs] = useState<Completion[]>([]);
  const [prizes, setPrizes] = useState<EventPrize[]>([]);
  const [url, setUrl] = useState("");
  const [live, setLive] = useState(false);
  const [wins, setWins] = useState<Completion[]>([]);
  const [endAt, setEndAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [auto, setAuto] = useState(false);
  const [demoPin, setDemoPin] = useState<string | null>(null);
  const liveRef = useRef(false);
  const refs = useRef({ people: new Map<string, Profile>(), quests: new Map<string, Quest>(), sponsors: new Map<string, Sponsor>() });
  const wonSeen = useRef(new Set<string>());
  const paidSeen = useRef(new Set<string>());
  const lastSpoke = useRef(0);

  const pById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const qById = useMemo(() => new Map(quests.map((q) => [q.id, q])), [quests]);
  const sById = useMemo(() => new Map(sponsors.map((s) => [s.id, s])), [sponsors]);
  useEffect(() => { refs.current = { people: pById, quests: qById, sponsors: sById }; }, [pById, qById, sById]);
  useEffect(() => { liveRef.current = live; }, [live]);

  const onWin = useCallback((c: Completion) => {
    setWins((w) => [...w, c]);
    setTimeout(() => setWins((w) => w.filter((x) => x.id !== c.id)), 4500);
    setTimeout(() => confetti({ particleCount: 200, spread: 120, origin: { y: 0.5 }, colors: ["#3ecf8e", "#ffcc4d", "#ff5c8a", "#ffffff"] }), 300);
    if (liveRef.current) {
      levelUp();
      const { people, quests, sponsors } = refs.current;
      const q = quests.get(c.quest_id); const s = q && sponsors.get(q.sponsor_id);
      setTimeout(() => say(`${first(people.get(c.profile_id)?.name)} just solved a problem for ${s?.name ?? "a sponsor"}. Plus ${q?.points ?? ""} points!`), 900);
    }
  }, []);

  useEffect(() => {
    setUrl(`${process.env.NEXT_PUBLIC_SITE_URL || window.location.origin}/join`);
    (async () => {
      const loadPrizes = () => supabase.from("event_prizes").select("*").order("place").then(({ data }) => setPrizes((data ?? []) as EventPrize[]));
      loadPrizes();
      const [{ data: ps }, { data: ss }, { data: qs }, { data: cs }] = await Promise.all([
        supabase.from("profiles").select(PROFILE_COLS).order("created_at"),
        supabase.from("sponsors").select("*"),
        supabase.from("quests").select("*"),
        supabase.from("completions").select("*").order("created_at"),
      ]);
      setPeople((ps ?? []) as Profile[]); setSponsors((ss ?? []) as Sponsor[]); setQuests((qs ?? []) as Quest[]);
      setSubs((cs ?? []) as Completion[]);
      (cs ?? []).forEach((c: Completion) => { if (c.status === "won") wonSeen.current.add(c.id); if (c.paid_out) paidSeen.current.add(c.id); });
    })();

    const ch = supabase.channel("live")
      .on("postgres_changes", { event: "*", schema: "public", table: "event_prizes" }, () =>
        supabase.from("event_prizes").select("*").order("place").then(({ data }) => setPrizes((data ?? []) as EventPrize[])))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "sponsors" }, (p) =>
        setSponsors((xs) => xs.map((x) => (x.id === (p.new as Sponsor).id ? (p.new as Sponsor) : x))))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "profiles" }, (p) => {
        const row = p.new as Profile;
        setPeople((xs) => (xs.some((x) => x.id === row.id) ? xs : [...xs, row]));
        if (liveRef.current) coin();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "quests" }, (p) => {
        const q = p.new as Quest;
        if (!q?.id) return;
        const prev = refs.current.quests.get(q.id);
        const newlyFunded = !!prev && !prev.funded && q.funded;
        setQuests((xs) => { const i = xs.findIndex((x) => x.id === q.id); if (i === -1) return [...xs, q]; const y = [...xs]; y[i] = q; return y; });
        {
          if (newlyFunded && liveRef.current) {
            coin(); setTimeout(coin, 150); setTimeout(coin, 300);
            const s = refs.current.sponsors.get(q.sponsor_id);
            say(`${s?.name ?? "A sponsor"} just put ${Math.round(q.bounty_cents / 100)} dollars on the table!`);
            confetti({ particleCount: 120, spread: 90, origin: { y: 0.2 }, colors: ["#85bb65", "#9fd67f", "#ffffff"] });
          }
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "completions" }, (p) => {
        const c = p.new as Completion;
        if (!c?.id) return;
        setSubs((xs) => { const i = xs.findIndex((x) => x.id === c.id); if (i === -1) return [...xs, c]; const y = [...xs]; y[i] = c; return y; });
        if (c.status === "won" && !wonSeen.current.has(c.id)) { wonSeen.current.add(c.id); onWin(c); }
        else if (c.paid_out && !paidSeen.current.has(c.id)) {
          paidSeen.current.add(c.id);
          const { people, quests } = refs.current; const q = quests.get(c.quest_id);
          confetti({ particleCount: 220, spread: 140, origin: { y: 0.4 }, colors: ["#85bb65", "#9fd67f", "#ffcc4d", "#ffffff"] });
          if (liveRef.current) { levelUp(); say(`${first(people.get(c.profile_id)?.name)} just got paid ${Math.round((q?.bounty_cents ?? 0) / 100)} dollars!`); }
        }
        else if (p.eventType === "INSERT" && liveRef.current) {
          coin();
          if (Date.now() - lastSpoke.current > 6000) {
            lastSpoke.current = Date.now();
            const { people, quests, sponsors } = refs.current;
            const q = quests.get(c.quest_id); const s = q && sponsors.get(q.sponsor_id);
            say(`${first(people.get(c.profile_id)?.name)} is taking on ${s?.name ?? "a sponsor"}.`);
          }
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [onWin]);

  // Final Round timer (press F)
  useEffect(() => { if (!endAt) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [endAt]);
  const remaining = endAt ? Math.max(0, Math.ceil((endAt - now) / 1000)) : null;
  const over = remaining === 0;
  const blew = useRef(false);
  useEffect(() => { if (over && !blew.current) { blew.current = true; if (live) { horn(); setTimeout(() => say("Time! Sponsors, pick your winners."), 1300); } } }, [over, live]);
  const start = useCallback(() => { blew.current = false; setEndAt(Date.now() + FINAL_ROUND_SECONDS * 1000); setNow(Date.now()); }, []);
  useEffect(() => { setDemoPin(new URLSearchParams(window.location.search).get("demo")); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "f") start();
      if (demoPin && key === "d") setAuto((a) => !a);
      if (demoPin && key === "r" && confirm("Remove all demo players and unfund prizes?"))
        fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: demoPin, action: "reset" }) })
          .then(() => window.location.reload());
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [start, demoPin]);
  // Demo autoplay: one simulated action every ~4 seconds
  useEffect(() => {
    if (!auto || !demoPin) return;
    const tick = () => fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: demoPin, action: "auto" }) });
    tick();
    const t = setInterval(tick, 4000 + Math.random() * 1500);
    return () => clearInterval(t);
  }, [auto, demoPin]);

  const scores = useMemo(() => standings(subs, new Map(quests.map((q) => [q.id, q.points]))).slice(0, 7).map((x) => [x.id, x.pts] as const), [subs, quests]);
  const grand = prizes.reduce((a, p) => a + p.amount_cents, 0);
  const guilds = useMemo(() => sponsors.map((s) => {
    const mine = subs.filter((c) => qById.get(c.quest_id)?.sponsor_id === s.id);
    return { s, subs: mine.length, solved: mine.filter((c) => c.status === "won").length, builders: new Set(mine.map((c) => c.profile_id)).size };
  }), [sponsors, subs, qById]);
  const maxB = Math.max(1, ...guilds.map((g) => g.builders));
  const feed = [...subs].sort((a, b) => (b.awarded_at ?? b.created_at).localeCompare(a.awarded_at ?? a.created_at)).slice(0, 5);
  const solved = subs.filter((c) => c.status === "won").length;
  const pool = quests.filter((q) => q.funded).reduce((a, q) => a + q.bounty_cents, 0);
  const paid = subs.filter((c) => c.paid_out).reduce((a, c) => a + (qById.get(c.quest_id)?.bounty_cents ?? 0), 0);
  const mmss = remaining != null ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}` : "";

  return (
    <main className="relative grid h-dvh grid-cols-[340px_1fr_380px] gap-6 overflow-hidden p-7">
      <AnimatePresence>
        {!live && (
          <motion.button key="start" exit={{ opacity: 0 }} onClick={() => { unlockAudio(); setLive(true); coin(); }}
            className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-night/95">
            <span className="float text-8xl">🗺️</span>
            <span className="pixel glow mt-8 text-4xl text-mint">PRESS START</span>
            <span className="mt-5 text-xl text-ink/60">Turns on sound and the announcer · press F for the Final Round{demoPin && " · D = demo autoplay · R = reset demo"}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Win overlay */}
      <AnimatePresence>
        {wins.slice(0, 1).map((c) => {
          const p = pById.get(c.profile_id); const q = qById.get(c.quest_id); const s = q && sById.get(q.sponsor_id);
          return (
            <motion.div key={c.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center bg-night/80 backdrop-blur-sm">
              <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", bounce: 0.6 }}><Avatar p={p} size={180} /></motion.div>
              <motion.p initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }} className="pixel shine mt-10 text-4xl">PROBLEM SOLVED</motion.p>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-6 text-5xl font-bold">{p?.name}</motion.p>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="mt-3 text-3xl" style={{ color: s?.color }}>
                {s?.emoji} {s?.name}: {q?.title} <span className="text-gold">+{q?.points}</span>
                {q?.funded && <span className="text-[#9fd67f]"> · {usd(q.bounty_cents)}</span>}
              </motion.p>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <AnimatePresence>
        {over && (
          <motion.div key="over" initial={{ y: -200 }} animate={{ y: 0 }} exit={{ y: -200 }} transition={{ type: "spring", bounce: 0.5 }}
            className="pixel absolute inset-x-0 top-0 z-30 bg-pink py-6 text-center text-3xl text-night">⏰ TIME! SPONSORS, PICK YOUR WINNERS</motion.div>
        )}
      </AnimatePresence>

      {auto && <div className="pixel absolute bottom-2 right-3 z-20 text-[8px] text-ink/30">● AUTO</div>}

      {/* Left: title + QR + stats */}
      <section className="flex flex-col">
        <h1 className="pixel glow text-4xl leading-tight text-mint">SIDE<br />QUEST</h1>
        <p className="mt-3 text-lg text-ink/70">Solve real problems for the sponsors. Win points. Get noticed.</p>
        <div className="card mt-5 bg-ink p-4">{url && <QRCodeSVG value={url} size={280} bgColor="#eef3f8" fgColor="#0b0f14" className="h-auto w-full" />}</div>
        <p className="pixel mt-4 text-center text-sm text-gold">SCAN TO PLAY</p>
        {prizes.length > 0 && (
          <div className="card mt-4 p-4" style={{ borderColor: "#ffcc4d" }}>
            <p className="pixel text-center text-[10px] text-gold">TOP {prizes.length} WIN {usd(grand)}</p>
            <div className="mt-2 flex flex-col gap-1">
              {prizes.map((pz) => {
                const ps = pz.sponsor_id ? sById.get(pz.sponsor_id) : undefined;
                return (
                  <div key={pz.place} className="flex items-center gap-2 text-lg">
                    <span className="pixel w-10 text-[10px] text-ink/60">{ordinal(pz.place)}</span>
                    <span className="pixel text-sm text-[#9fd67f]">{usd(pz.amount_cents)}</span>
                    <span className="ml-auto truncate text-sm" style={{ color: ps?.color }}>{ps ? `${ps.emoji} ${ps.name}` : ""}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div className="card mt-4 p-4 text-center" style={{ borderColor: "#85bb65" }}>
          <p className="pixel text-[10px] text-[#9fd67f]">PROBLEM BOUNTIES</p>
          <motion.p key={pool} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="pixel mt-2 text-3xl text-[#9fd67f]">{usd(pool)}</motion.p>
          <p className="mt-1 text-sm text-ink/60">{usd(paid)} paid out via Stripe</p>
        </div>
        {remaining != null && !over && (
          <motion.p animate={{ scale: remaining <= 10 ? [1, 1.15, 1] : 1 }} transition={{ repeat: remaining <= 10 ? Infinity : 0, duration: 1 }}
            className="pixel mt-4 text-center text-xl text-pink">FINAL ROUND {mmss}</motion.p>
        )}
        <div className="mt-auto grid grid-cols-3 gap-3 text-center">
          {[["🧑‍💻", people.length, "players"], ["📨", subs.length, "solutions"], ["🏆", solved, "solved"]].map(([e, n, l]) => (
            <div key={String(l)} className="card p-3">
              <div className="text-2xl">{e}</div>
              <motion.div key={String(n)} initial={{ scale: 1.6, color: "#3ecf8e" }} animate={{ scale: 1, color: "#eef3f8" }} className="text-3xl font-bold">{n}</motion.div>
              <div className="text-sm text-ink/60">{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Center: leaderboard + feed */}
      <section className="flex min-h-0 flex-col">
        <h2 className="pixel text-sm text-gold">LEADERBOARD</h2>
        <div className="mt-3 flex flex-1 flex-col gap-3">
          {scores.length === 0 && <p className="card p-6 text-xl text-ink/60">No winners yet. First problem solved takes the crown 👑</p>}
          <AnimatePresence>
            {scores.map(([pid, pts], i) => {
              const p = pById.get(pid);
              return (
                <motion.div key={pid} layout initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", bounce: 0.3 }}
                  className="card flex items-center gap-4 px-4 py-3" style={i === 0 ? { borderColor: "#ffcc4d", boxShadow: "0 0 30px rgba(255,204,77,.25), 0 6px 0 #05080c" } : undefined}>
                  <span className="pixel w-10 text-lg text-ink/50">{i === 0 ? "👑" : `${i + 1}`}</span>
                  <Avatar p={p} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-2xl font-bold">{p?.name ?? "…"}</p>
                    <p className="truncate text-ink/50">{p?.building}</p>
                  </div>
                  {prizes[i] && <span className="pixel rounded-lg bg-[#85bb65]/20 px-2 py-1 text-xs text-[#9fd67f]">{usd(prizes[i].amount_cents)}</span>}
                  <motion.span key={pts} initial={{ scale: 1.8 }} animate={{ scale: 1 }} className={`pixel text-2xl ${i === 0 ? "shine" : "text-mint"}`}>{pts}</motion.span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        <div className="mt-4 h-48 space-y-2 overflow-hidden">
          <AnimatePresence initial={false}>
            {feed.map((c) => {
              const p = pById.get(c.profile_id); const q = qById.get(c.quest_id); const s = q && sById.get(q.sponsor_id);
              return (
                <motion.div key={c.id + c.status} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className={`truncate rounded-xl px-4 py-2 text-lg ${c.status === "won" ? "bg-gold/15" : "bg-panel"}`}>
                  {c.status === "won" ? "🏆 " : "📨 "}<b>{p?.name ?? "…"}</b>
                  <span className="text-ink/60">{c.status === "won" ? " solved " : " took on "}</span>
                  <span style={{ color: s?.color }}>{s?.name}: {q?.title}</span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </section>

      {/* Right: sponsors */}
      <section className="flex min-h-0 flex-col">
        <h2 className="pixel text-sm text-gold">SPONSORS</h2>
        <div className="mt-3 flex flex-1 flex-col gap-4">
          {guilds.map(({ s, subs, solved, builders }) => (
            <div key={s.id} className="card p-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{s.emoji}</span>
                <span className="text-2xl font-bold" style={{ color: s.color }}>{s.name}</span>
                {s.github && <span className="ml-auto truncate text-sm text-ink/45">github.com/{s.github}</span>}
              </div>
              <div className="mt-3 h-4 overflow-hidden rounded-full bg-night">
                <motion.div animate={{ width: `${(builders / maxB) * 100}%` }} transition={{ type: "spring", stiffness: 60 }}
                  className="h-full rounded-full" style={{ background: s.color }} />
              </div>
              <p className="mt-2 text-ink/70">{builders} builders · {subs} solutions · <span className="text-gold">{solved} solved</span></p>
              <p className="mt-1 truncate text-sm text-ink/45">{quests.filter((q) => q.sponsor_id === s.id).length} problems · <span className="text-[#9fd67f]">{usd(quests.filter((q) => q.sponsor_id === s.id && q.funded).reduce((a, q) => a + q.bounty_cents, 0))} funded</span></p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
