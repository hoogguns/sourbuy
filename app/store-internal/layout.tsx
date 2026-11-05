import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { storeBase } from "@/lib/paths";

// Belt and braces: middleware already sends X-Robots-Tag, and nothing links here.
export const metadata: Metadata = {
  title: { default: "Sour Buy Store", template: "%s · Sour Buy Store" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};
export const dynamic = "force-dynamic";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const base = storeBase();
  if (!base) notFound();
  // Only requests that came in through the secret prefix carry the secret in this header (middleware
  // sets it and strips any copy sent by a browser), so /store-internal itself stays a plain 404.
  if ((await headers()).get("x-sb-store") !== base.slice(1)) notFound();
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link href={base} className="tap inline-flex items-center text-2xl font-extrabold tracking-tight text-forest">Sour Buy Store</Link>
        <Link href={`${base}/cart`} className="tap inline-flex items-center rounded-full border-2 border-forest px-4 font-bold text-forest">Cart</Link>
      </div>
      <p className="mb-6 rounded-xl bg-lemon px-4 py-2 text-sm font-semibold text-forest">Preview — checkout places test orders and charges nothing.</p>
      {children}
    </div>
  );
}
