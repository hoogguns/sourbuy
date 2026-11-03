import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getViewer } from "@/lib/auth";
import { authConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const v = await getViewer();
  if (v.userId) redirect("/account");
  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <h1 className="text-4xl font-extrabold tracking-tight text-forest">Sign in</h1>
      <p className="mt-3 text-ink/75">
        No password to forget. We&rsquo;ll email you a one-time sign-in link. You don&rsquo;t need an account to get a quote — it just keeps your
        quotes and orders in one place.
      </p>
      {sp.error === "link" && (
        <p role="alert" className="mt-5 rounded-xl bg-sour/10 p-3 font-semibold text-sour">
          That link expired or was opened on a different device. Request a fresh one below.
        </p>
      )}
      {authConfigured() ? <LoginForm next={sp.next ?? "/account"} /> : <p className="mt-6 rounded-xl bg-lemon p-4">Sign-in isn&rsquo;t configured on this server yet.</p>}
    </div>
  );
}
