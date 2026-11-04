"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const redirect = new URL("/auth/callback", window.location.origin);
    redirect.searchParams.set("next", next.startsWith("/") && !next.startsWith("//") ? next : "/account");
    const { error } = await supabaseBrowser().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect.toString() } });
    if (error) {
      setState("error");
      setMessage(error.status === 429 ? "Too many sign-in emails just now. Give it a few minutes." : "We couldn't send that link. Check the address and try again.");
    } else setState("sent");
  }

  if (state === "sent")
    return (
      <div className="mt-8 rounded-2xl bg-mist p-5" role="status">
        <p className="text-lg font-bold text-forest">Check your inbox.</p>
        <p className="mt-1 text-ink/80">We sent a sign-in link to {email}. Open it on this same device and browser — that&rsquo;s how we know it&rsquo;s really you.</p>
      </div>
    );

  return (
    <form onSubmit={send} className="mt-8">
      <label htmlFor="email" className="font-semibold">Email address</label>
      <input id="email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
        className="mt-2 w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-lg outline-none focus:border-forest" />
      {state === "error" && <p role="alert" className="mt-3 font-semibold text-sour">{message}</p>}
      <button type="submit" disabled={state === "sending"} className="tap mt-4 w-full rounded-full bg-forest py-3 text-lg font-extrabold text-lime disabled:opacity-60">
        {state === "sending" ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
