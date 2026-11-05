import { getSetting } from "@/lib/data";
import { HELPER_COOKIE, checkHelperKey, helperSecret, isRevoked, type HelperKeyRecord } from "@/lib/helper-key";
import { isSameOrigin, json, rateLimit } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Back to the /helper page with a status, the way a plain HTML form expects (303 = "now GET this"). */
const back = (query: string, cookie?: string) =>
  new Response(null, { status: 303, headers: { location: `/helper?${query}`, "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) } });

const cookieFor = (value: string, maxAgeSeconds: number) =>
  `${HELPER_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;

/**
 * The /helper form: remembers a helper key in this browser (an HttpOnly cookie, so page scripts can't read
 * it), or forgets it. Only real, unexpired, unrevoked keys are stored; anything else is refused.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  const form = await req.formData().catch(() => null);
  if (form?.get("action") === "forget") return back("forgot=1", cookieFor("", 0));
  if (!(await rateLimit("helper", req, 10, 3600))) return back("err=slow");

  const key = String(form?.get("key") ?? "").trim();
  const helper = checkHelperKey(key, helperSecret());
  if (!helper || isRevoked(await getSetting<HelperKeyRecord[]>("helper_keys", []), helper.id)) return back("err=invalid");
  const seconds = Math.max(60, Math.floor((helper.expiresAt.getTime() - Date.now()) / 1000));
  return back("ok=1", cookieFor(key, seconds));
}
