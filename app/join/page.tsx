"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { supabase } from "@/lib/supabase";

type Luma = { name: string; avatar_url: string | null; bio: string; luma_url: string };

export default function Join() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [lumaInput, setLumaInput] = useState("");
  const [lumaBusy, setLumaBusy] = useState(false);
  const [lumaMsg, setLumaMsg] = useState("");
  const [luma, setLuma] = useState<Luma | null>(null);
  const [name, setName] = useState("");
  const [building, setBuilding] = useState("");
  const [need, setNeed] = useState("");
  const [optIn, setOptIn] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const uid = data.session?.user.id;
      if (!uid) return;
      const { data: p } = await supabase.from("profiles").select("id").eq("id", uid).maybeSingle();
      if (p) router.replace("/me");
    });
  }, [router]);

  async function pullLuma() {
    if (!lumaInput.trim()) return;
    setLumaBusy(true); setLumaMsg("");
    try {
      const r = await fetch(`/api/luma?url=${encodeURIComponent(lumaInput)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setLuma(j); setName((n) => n || j.name); setBuilding((b) => b || j.bio);
    } catch (e: unknown) {
      setLumaMsg(e instanceof Error ? e.message : "Couldn't reach Luma. Just type it in!");
    } finally { setLumaBusy(false); }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      let { data: s } = await supabase.auth.getSession();
      if (!s.session) {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
        s = (await supabase.auth.getSession()).data;
      }
      const id = s.session!.user.id;
      const { error } = await supabase.from("profiles").upsert({
        id, name: name.trim(), building: building.trim(), need: need.trim(), opt_in: optIn,
        avatar_url: luma?.avatar_url ?? `https://api.dicebear.com/9.x/pixel-art/svg?seed=${encodeURIComponent(name.trim().replace(/ /g, "-"))}`,
        luma_url: luma?.luma_url ?? null,
      });
      if (error) throw error;
      fetch("/api/pick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      router.push("/me");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Something broke. Try again.");
      setBusy(false);
    }
  }

  const field = "w-full rounded-2xl bg-panel border-2 border-line px-4 py-4 text-lg placeholder:text-ink/40 focus:outline-none focus:border-mint";
  const item = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } };

  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <motion.div initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: "spring", bounce: 0.5 }}>
        <div className="float inline-block text-6xl">🗺️</div>
        <h1 className="pixel glow mt-4 text-3xl leading-snug text-mint">SIDE<br />QUEST</h1>
        <p className="mt-3 text-lg text-ink/70">Get 3 quests picked for what you're building. Each one is a real conversation with a sponsor. Climb the board.</p>
      </motion.div>

      <div className="mt-8">
        <AnimatePresence mode="wait">
          {luma ? (
            <motion.div key="card" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card flex items-center gap-4 p-3">
              {luma.avatar_url ? <img src={luma.avatar_url} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <div className="text-4xl">🧑‍💻</div>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold">{luma.name}</p>
                <p className="text-sm font-semibold text-mint">Pulled from Luma ✓</p>
              </div>
              <button type="button" onClick={() => setLuma(null)} className="px-2 text-sm underline">Change</button>
            </motion.div>
          ) : (
            <motion.div key="input" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <label className="text-sm font-semibold text-ink/70">Fast lane: paste your Luma profile (optional)</label>
              <div className="mt-2 flex gap-2">
                <input value={lumaInput} onChange={(e) => setLumaInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), pullLuma())}
                  placeholder="luma.com/user/yourname" inputMode="url" autoCapitalize="none" autoCorrect="off" className={`${field} py-3`} />
                <button type="button" onClick={pullLuma} disabled={lumaBusy} className="btn shrink-0 bg-ink px-4 font-bold text-night disabled:opacity-60">
                  {lumaBusy ? "…" : "Pull"}
                </button>
              </div>
              {lumaMsg && <p className="mt-2 text-sm text-gold">{lumaMsg}</p>}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="mt-5 flex items-center gap-3 text-sm text-ink/40"><span className="h-px flex-1 bg-line" />or just type<span className="h-px flex-1 bg-line" /></div>
      </div>

      <motion.form onSubmit={submit} className="mt-5 flex flex-col gap-4" initial="hidden" animate="show"
        variants={{ show: { transition: { staggerChildren: 0.08, delayChildren: 0.2 } } }}>
        <motion.input variants={item} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" required maxLength={60} className={field} />
        <motion.input variants={item} value={building} onChange={(e) => setBuilding(e.target.value)} placeholder="What are you building?" required maxLength={140} className={field} />
        <motion.input variants={item} value={need} onChange={(e) => setNeed(e.target.value)} placeholder="What would help you most tonight?" required maxLength={140} className={field} />
        <motion.label variants={item} className="flex items-center gap-3 text-ink/80">
          <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="h-5 w-5 accent-mint" />
          Sponsors I meet can follow up with me after
        </motion.label>
        <motion.button variants={item} disabled={busy} className="btn mt-2 bg-mint py-4 text-xl font-bold text-night disabled:opacity-60">
          {busy ? "Loading quests…" : "Start my quest ▶"}
        </motion.button>
        {err && <p className="text-pink">{err}</p>}
      </motion.form>
    </main>
  );
}
