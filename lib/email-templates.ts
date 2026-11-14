/** Email bodies as pure functions (unit-tested). Plain text first; the HTML is the same words, escaped. */
import { prepSteps } from "./accept-copy";

export interface Email { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const usd = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;

type Button = { label: string; url: string };

/** Turns paragraphs (and up to a couple of buttons) into a small, inline-styled HTML email. */
function render(paragraphs: string[], button?: Button | Button[]): string {
  const ps = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const btn = (Array.isArray(button) ? button : button ? [button] : [])
    .map((b) => `<p style="margin:20px 0"><a href="${esc(b.url)}" style="background:#173B30;color:#C6F36B;padding:12px 20px;border-radius:999px;font-weight:700;text-decoration:none;display:inline-block">${esc(b.label)}</a></p>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#FAFAF5;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#17211C">
<div style="max-width:560px;margin:0 auto;padding:24px 20px"><p style="font-weight:800;font-size:20px;color:#173B30;margin:0 0 18px">Sour Buy</p>${ps}${btn}
<p style="margin:24px 0 0;font-size:12px;color:#6B756F">Your phone might be sour. Our offer shouldn't be.</p></div></body></html>`;
}

const METHOD = { MAIL_IN: "mail-in", DROPOFF: "same-day drop-off", COURIER: "same-day courier pickup" } as const;

export function orderAccepted(o: {
  name: string; txnRef: string; model: string; method: keyof typeof METHOD; amountCents: number; trackUrl: string;
  /** Mail-in, when the prepaid USPS label was made straight away. */
  label?: { url: string; tracking: string } | null;
}): Email {
  const first = o.name.split(/\s+/)[0] || "there";
  const next =
    o.method === "MAIL_IN"
      ? o.label
        ? `Your prepaid USPS label is ready (tracking ${o.label.tracking}). Print it, tape it to a small padded box, and drop it at any post office or hand it to your mail carrier. It's free for you, and the link stays on your tracking page too.`
        : "Next, we'll email you a prepaid shipping label. Please don't ship the phone until it arrives."
      : "Next, we'll get in touch to confirm a real time and place. Nothing is booked until we both confirm it.";
  const paras = [
    `Hi ${first},`,
    `You accepted ${usd(o.amountCents)} for your ${o.model} (${METHOD[o.method]}). Your order number is ${o.txnRef}.`,
    next,
    `Before it leaves your hands: ${prepSteps(o.model)}.`,
    "Your private tracking link is below. Anyone with it can see your order status, so keep it to yourself.",
    "The final price is confirmed when we inspect the phone. If it's in better shape than you said, the offer goes up.",
  ];
  return {
    subject: `Order ${o.txnRef}: you accepted ${usd(o.amountCents)}`,
    text: `${paras.join("\n\n")}\n\n${o.label ? `Print your USPS label: ${o.label.url}\n` : ""}Track your order: ${o.trackUrl}\n`,
    html: render(paras, o.label ? [{ label: "Print my USPS label", url: o.label.url }, { label: "Track my order", url: o.trackUrl }] : { label: "Track my order", url: o.trackUrl }),
  };
}

export function statusChanged(o: { txnRef: string; statusLabel: string; note?: string | null; amountCents?: number | null }): Email {
  const paras = [
    `Your order ${o.txnRef} is now: ${o.statusLabel}.`,
    ...(o.note ? [o.note] : []),
    ...(o.amountCents ? [`Current offer: ${usd(o.amountCents)}.`] : []),
    "Open the tracking link from your first email for the full history. Questions? Just reply to this email.",
  ];
  return { subject: `Order ${o.txnRef}: ${o.statusLabel}`, text: paras.join("\n\n") + "\n", html: render(paras) };
}

export function challengeReply(o: { ticketRef: string; decision: "APPROVED" | "DECLINED" | "NEEDS_INFO"; response?: string | null; revisedCents?: number | null }): Email {
  const head =
    o.decision === "APPROVED"
      ? `Good news on your price challenge ${o.ticketRef}: we can offer ${o.revisedCents ? usd(o.revisedCents) : "more"}.`
      : o.decision === "NEEDS_INFO"
        ? `We need a little more information about your price challenge ${o.ticketRef}.`
        : `We looked hard at your price challenge ${o.ticketRef}, and we can't beat that one.`;
  const paras = [head, ...(o.response ? [o.response] : []), "Reply to this email with any questions — a real person reads it."];
  return { subject: `Your price challenge ${o.ticketRef}`, text: paras.join("\n\n") + "\n", html: render(paras) };
}

export function adminAlert(o: { title: string; preview: string; url: string }): Email {
  const paras = [o.preview, "Contact details stay in the dashboard — they're never put in alert emails."];
  return { subject: `[Sour Buy] ${o.title}`, text: `${paras.join("\n\n")}\n\n${o.url}\n`, html: render(paras, { label: "Open in admin", url: o.url }) };
}
