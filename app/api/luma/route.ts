import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Accepts: lu.ma/u/handle, luma.com/u/handle, lu.ma/user/usr-xxx, @handle, or handle
function normalize(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (/^@?[\w.-]{2,40}$/.test(s)) return `https://lu.ma/u/${s.replace(/^@/, "")}`;
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./, "");
    if (!["lu.ma", "luma.com"].includes(host)) return null;
    if (!/^\/(u|user)\/[\w.-]+\/?$/.test(u.pathname)) return null;
    return `https://${host}${u.pathname}`;
  } catch {
    return null;
  }
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

function meta(html: string, prop: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re);
  return m ? decode(m[1] ?? m[2] ?? "").trim() : "";
}

// Luma is a Next.js site; its page data usually has the user object.
function nextData(html: string): { name?: string; avatar?: string; bio?: string } {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return {};
  try {
    const data = JSON.parse(m[1]);
    let found: { name?: string; avatar?: string; bio?: string } = {};
    const walk = (o: unknown, depth = 0) => {
      if (!o || typeof o !== "object" || depth > 8 || found.name) return;
      const r = o as Record<string, unknown>;
      if (typeof r.name === "string" && typeof r.avatar_url === "string") {
        found = { name: r.name, avatar: r.avatar_url, bio: typeof r.bio_short === "string" ? r.bio_short : undefined };
        return;
      }
      Object.values(r).forEach((v) => walk(v, depth + 1));
    };
    walk(data);
    return found;
  } catch {
    return {};
  }
}

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  const url = normalize(raw);
  if (!url) return NextResponse.json({ error: "That doesn't look like a Luma profile link" }, { status: 400 });

  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; ColdBrew/1.0)", accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: "Couldn't find that Luma profile" }, { status: 404 });
    const html = await res.text();

    const nd = nextData(html);
    const ogTitle = meta(html, "og:title").replace(/\s*[·|–-]\s*Luma\s*$/i, "");
    const name = (nd.name || ogTitle).trim();
    const avatar = nd.avatar || meta(html, "og:image");
    let bio = (nd.bio || meta(html, "og:description") || meta(html, "description")).trim();
    if (/^(luma|see events)/i.test(bio) || /delightful events/i.test(bio)) bio = ""; // generic Luma text, not a bio

    if (!name) return NextResponse.json({ error: "Couldn't read that profile. Just type it in!" }, { status: 422 });
    return NextResponse.json({ name, avatar_url: avatar || null, bio: bio.slice(0, 140), luma_url: res.url || url });
  } catch {
    return NextResponse.json({ error: "Luma didn't answer. Just type it in!" }, { status: 502 });
  }
}
