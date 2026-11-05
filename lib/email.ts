import "server-only";
import { db } from "./db";
import { getSetting } from "./data";
import { sha256 } from "./security";
import type { Email } from "./email-templates";

export type SendStatus = "SENT" | "FAILED" | "SKIPPED_NO_PROVIDER";

export const emailConfigured = () => !!process.env.RESEND_API_KEY;

/**
 * Sends through Resend's HTTP API (free tier: 3,000 emails a month). No SDK — one fetch is all it takes.
 * Without RESEND_API_KEY it records a SKIPPED row and returns, so nothing upstream ever breaks.
 * We log the template, a hash of the address and the outcome — never the message body, because
 * bodies can carry private tracking links.
 */
export async function sendEmail(to: string, mail: Email, meta: { template: string; ref?: string }): Promise<SendStatus> {
  let status: SendStatus = "SKIPPED_NO_PROVIDER";
  let providerRef: string | null = null;
  let error: string | null = null;
  const key = process.env.RESEND_API_KEY;
  if (key) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Sour Buy <hello@sourbuy.com>",
          to: [to],
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          ...(process.env.NEXT_PUBLIC_CONTACT_EMAIL ? { reply_to: process.env.NEXT_PUBLIC_CONTACT_EMAIL } : {}),
        }),
        signal: AbortSignal.timeout(6000),
      });
      const body = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
      if (r.ok) { status = "SENT"; providerRef = body.id ?? null; }
      else { status = "FAILED"; error = `${r.status} ${body.message ?? ""}`.slice(0, 300); }
    } catch (e) {
      status = "FAILED";
      error = String(e).slice(0, 300);
    }
  }
  try {
    await db()`insert into app.email_log (template, to_hash, ref, status, provider_ref, error)
      values (${meta.template}, ${sha256(to.trim().toLowerCase())}, ${meta.ref ?? null}, ${status}, ${providerRef}, ${error})`;
  } catch {
    /* logging must never break the request */
  }
  return status;
}

/** Owner alerts go to the admin_email setting, when email_admin_alerts is on. */
export async function emailAdmin(mail: Email, meta: { template: string; ref?: string }): Promise<SendStatus | null> {
  if (!(await getSetting<boolean>("email_admin_alerts", true))) return null;
  const to = await getSetting<string>("admin_email", "");
  if (!to || !to.includes("@")) return null;
  return sendEmail(to, mail, meta);
}

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
