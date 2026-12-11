import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export type Sponsor = { id: string; slug: string; name: string; color: string; emoji: string; wants: string | null; github?: string | null };
export type EventPrize = { place: number; amount_cents: number; sponsor_id: string | null };
export type Quest = { id: string; sponsor_id: string; title: string; detail: string | null; points: number; created_at: string; bounty_cents: number; funded: boolean };
export type Profile = {
  id: string; name: string; building: string; need: string; created_at: string;
  avatar_url?: string | null; luma_url?: string | null; opt_in?: boolean;
};
export type Pick = { profile_id: string; quest_id: string; reason: string | null };
export type Completion = { id: string; profile_id: string; quest_id: string; answer: string; status: "submitted" | "won"; created_at: string; awarded_at: string | null; paid_out: boolean };
export const PROFILE_COLS = "id,name,building,need,created_at,avatar_url,luma_url,opt_in";

export const ghUrl = (h?: string | null) => (h ? `https://github.com/${h}` : null);
export const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 >> 3 ^ 1 && n % 10] || "th"}`;
export const usd = (cents: number) => `$${Math.round(cents / 100).toLocaleString()}`;

// Leaderboard order: most points first; ties go to whoever got there first.
export function standings(subs: Completion[], pts: Map<string, number>) {
  const t = new Map<string, { pts: number; at: string }>();
  subs.filter((c) => c.status === "won").forEach((c) => {
    const x = t.get(c.profile_id) ?? { pts: 0, at: "" };
    x.pts += pts.get(c.quest_id) ?? 0;
    const at = c.awarded_at ?? c.created_at;
    if (at > x.at) x.at = at;
    t.set(c.profile_id, x);
  });
  return [...t.entries()].sort((a, b) => b[1].pts - a[1].pts || a[1].at.localeCompare(b[1].at)).map(([id, x]) => ({ id, pts: x.pts }));
}
