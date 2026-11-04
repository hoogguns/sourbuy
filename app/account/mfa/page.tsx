import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { MfaPanel } from "@/components/auth/MfaPanel";

export const metadata: Metadata = { title: "Verify it's you", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function MfaPage() {
  const v = await getViewer();
  if (!v.userId) redirect("/login?next=/account/mfa");
  if (!v.isAdmin) notFound();
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest">Two-step verification</h1>
      <p className="mt-3 text-ink/75">Admin tools need a code from an authenticator app (1Password, Google Authenticator, Authy…) on top of your email link.</p>
      {v.aal2 ? <p className="mt-6 rounded-xl bg-mist p-4 font-semibold text-forest">This session is verified.</p> : <MfaPanel />}
    </div>
  );
}
