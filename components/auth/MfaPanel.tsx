"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

type Mode = { kind: "loading" } | { kind: "verify"; factorId: string } | { kind: "enroll"; factorId: string; qr: string; secret: string } | { kind: "error"; msg: string };

export function MfaPanel() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) return setMode({ kind: "error", msg: "Couldn't load your verification settings." });
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) return setMode({ kind: "verify", factorId: verified.id });
      // Clear half-finished enrollments so the new QR code is the only one.
      for (const f of data.all.filter((f) => f.status === "unverified")) await sb.auth.mfa.unenroll({ factorId: f.id });
      const en = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Sour Buy admin ${new Date().toISOString().slice(0, 10)}` });
      if (en.error || !en.data) return setMode({ kind: "error", msg: "Couldn't start setup. Is TOTP MFA enabled in Supabase Auth?" });
      setMode({ kind: "enroll", factorId: en.data.id, qr: en.data.totp.qr_code, secret: en.data.totp.secret });
    })();
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (mode.kind !== "verify" && mode.kind !== "enroll") return;
    setBusy(true); setErr("");
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId: mode.factorId, code: code.trim() });
    setBusy(false);
    if (error) return setErr("That code didn't work. Codes change every 30 seconds — try the current one.");
    router.push("/account");
    router.refresh();
  }

  if (mode.kind === "loading") return <p className="mt-6 text-ink/60">Loading…</p>;
  if (mode.kind === "error") return <p role="alert" className="mt-6 rounded-xl bg-sour/10 p-4 font-semibold text-sour">{mode.msg}</p>;

  return (
    <form onSubmit={verify} className="mt-6">
      {mode.kind === "enroll" && (
        <div className="mb-6 rounded-2xl bg-white p-5 text-center">
          <p className="font-bold text-forest">Scan this with your authenticator app</p>
          {/* Supabase returns the QR as an SVG data URL; next/image adds nothing here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mode.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto mt-3" />
          <p className="mt-3 text-sm text-ink/70">Can&rsquo;t scan? Enter this key: <code className="break-all font-mono font-semibold">{mode.secret}</code></p>
        </div>
      )}
      <label htmlFor="code" className="font-semibold">6-digit code</label>
      <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="mt-2 w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-center text-3xl font-bold tracking-[0.4em] outline-none focus:border-forest" />
      {err && <p role="alert" className="mt-3 font-semibold text-sour">{err}</p>}
      <button type="submit" disabled={busy || code.length !== 6} className="tap mt-4 w-full rounded-full bg-forest py-3 text-lg font-extrabold text-lime disabled:opacity-50">
        {busy ? "Checking…" : "Verify"}
      </button>
    </form>
  );
}
