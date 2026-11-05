import "server-only";
import { db } from "@/lib/db";
import { runMarketUpdate } from "./job";

/**
 * Runs the market check once a day inside the app itself — no cron job, no extra service, no secret
 * URL to protect. Every 30 minutes the server asks "is a check due?":
 *  - between 2 and 6 a.m. Utah time, due if the last one was 20+ hours ago (so it settles at night)
 *  - any other time, only if it's been 30+ hours (catch-up after downtime; also the first check after
 *    this feature ships)
 * The "claim" is a single UPDATE, so if two copies of the app are briefly running during a deploy,
 * only one of them does the check.
 */
const TICK_MS = 30 * 60_000;
const g = globalThis as unknown as { __sbMarketTimer?: ReturnType<typeof setInterval> };

function utahHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Denver" }).format(d));
}

async function claim(): Promise<boolean> {
  const h = utahHour();
  const gap = h >= 2 && h < 6 ? "20 hours" : "30 hours";
  const rows = await db()<{ key: string }[]>`
    update app.settings set value = to_jsonb(now()), updated_at = now()
    where key = 'market_last_run' and (value #>> '{}')::timestamptz < now() - ${gap}::interval
    returning key`;
  return rows.length > 0;
}

async function tick() {
  try {
    if (await claim()) {
      const r = await runMarketUpdate("SCHEDULE");
      console.log(`[market] daily check: ${r.applied} applied, ${r.proposed} waiting for review, ${r.unchanged} unchanged${r.errors.length ? `; errors: ${r.errors.join(" | ")}` : ""}`);
    }
  } catch (e) {
    console.error("[market] daily check failed:", (e as Error).message);
  }
}

export function startMarketScheduler() {
  if (g.__sbMarketTimer) return;
  if (process.env.CI || process.env.MARKET_JOB === "off" || process.env.NEXT_PHASE === "phase-production-build" || !process.env.DATABASE_URL) return;
  g.__sbMarketTimer = setInterval(tick, TICK_MS);
  g.__sbMarketTimer.unref?.();
  setTimeout(tick, 2 * 60_000).unref?.();
}
