import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { isSameOrigin, json, newSecret, rateLimit, sha256 } from "@/lib/security";
import { draftSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
const COOKIE = "sb_draft";
const MAX_AGE = 7 * 24 * 3600;

/** Anonymous, expiring, server-side wizard autosave keyed by a random cookie. */
export async function GET() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return json({ answers: {}, step: null });
  const [row] = await db()<{ answers: Record<string, unknown>; step: string | null }[]>`
    select answers, step from app.quote_drafts where session_token_hash = ${sha256(token)} and expires_at > now()`;
  return json(row ?? { answers: {}, step: null });
}

export async function PUT(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  if (!(await rateLimit("draft", req, 300, 600))) return json({ error: "Too many requests" }, 429);
  const parsed = draftSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid draft" }, 400);

  const jar = await cookies();
  let token = jar.get(COOKIE)?.value;
  if (!token) {
    token = newSecret();
    jar.set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE });
  }
  await db()`
    insert into app.quote_drafts (session_token_hash, answers, step, updated_at, expires_at)
    values (${sha256(token)}, ${db().json(parsed.data.answers as never)}, ${parsed.data.step ?? null}, now(), now() + interval '7 days')
    on conflict (session_token_hash) do update
      set answers = excluded.answers, step = excluded.step, updated_at = now(), expires_at = excluded.expires_at`;
  return json({ ok: true });
}
