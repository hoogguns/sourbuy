import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { HELPER_COOKIE, checkHelperKey, helperSecret } from "@/lib/helper-key";

export const metadata: Metadata = {
  title: "Helper access",
  description: "For the Sour Buy team and the assistants we've invited. Customers don't need this page.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric" });

/**
 * Where a browser (Brandon's, or an AI assistant's) enters a helper key once. After that, every request
 * from this browser carries it in a cookie and skips the anti-scraping limits.
 */
export default async function HelperPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; forgot?: string }> }) {
  const sp = await searchParams;
  const current = checkHelperKey((await cookies()).get(HELPER_COOKIE)?.value, helperSecret());

  return (
    <div className="mx-auto max-w-xl px-4 pb-16 pt-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest">Helper access</h1>
      <p className="mt-3 text-ink/80">
        For the Sour Buy team and the assistants we&rsquo;ve invited. If you&rsquo;ve been given a helper key, enter it here and this browser
        won&rsquo;t be slowed down by our anti-scraping limits. Selling a phone? You don&rsquo;t need this. <Link href="/sell" className="font-semibold text-forest underline">Get your offer here</Link>.
      </p>

      {sp.ok && <p role="status" className="mt-5 rounded-xl bg-lime/60 p-3 font-semibold text-forest">Done. This browser is set.</p>}
      {sp.forgot && <p role="status" className="mt-5 rounded-xl bg-mist p-3 font-semibold text-forest">This browser no longer has a helper key.</p>}
      {sp.err === "invalid" && <p role="alert" className="mt-5 rounded-xl bg-sour/10 p-3 font-semibold text-sour">That key didn&rsquo;t work. It may be mistyped, expired or switched off.</p>}
      {sp.err === "slow" && <p role="alert" className="mt-5 rounded-xl bg-sour/10 p-3 font-semibold text-sour">Too many tries. Wait a while, then try again.</p>}

      {current ? (
        <div className="mt-6 rounded-2xl border border-forest/10 bg-white p-5">
          <p className="font-semibold text-forest">This browser has a helper key until {day(current.expiresAt)}.</p>
          <form action="/api/helper" method="post" className="mt-4">
            <input type="hidden" name="action" value="forget" />
            <button className="tap inline-flex items-center rounded-full border-2 border-forest px-5 font-bold text-forest">Forget it on this browser</button>
          </form>
        </div>
      ) : (
        <form action="/api/helper" method="post" className="mt-6 rounded-2xl border border-forest/10 bg-white p-5">
          <label htmlFor="key" className="block font-semibold text-forest">Helper key</label>
          <input id="key" name="key" required autoComplete="off" spellCheck={false} placeholder="sbk_…"
            className="mt-2 w-full rounded-xl border-2 border-forest/20 px-4 py-3 font-mono text-sm outline-none focus:border-forest" />
          <button className="tap mt-4 inline-flex items-center rounded-full bg-forest px-6 font-extrabold text-lime">Use this key</button>
        </form>
      )}
    </div>
  );
}
