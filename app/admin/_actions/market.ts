"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { actorOf, audit, requireAdmin } from "@/lib/auth";
import { db, transaction } from "@/lib/db";
import { getSetting, invalidateCatalog } from "@/lib/data";
import { checkFeedUrl, maskUrl } from "@/lib/market/fetch";
import { applyProposals, dismissProposals, runMarketUpdate } from "@/lib/market/job";
import { cleanFormula, cleanFormulaSettings, cleanRules } from "@/lib/market/settings";

const PAGE = "/admin/market";

function back(kind: "ok" | "err", msg: string, path = PAGE): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);
}
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const ids = (f: FormData) => f.getAll("id").filter((v): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v));
/** "15" or "15%" → 0.15; blank → undefined */
const pct = (s: string) => (s === "" ? undefined : Number(s.replace("%", "")) / 100);

function summary(r: { applied: number; proposed: number; unchanged: number; errors: string[] }) {
  const parts = [`${r.applied} updated automatically`, `${r.proposed} waiting for you`, `${r.unchanged} unchanged`];
  return r.errors.length ? `Checked with problems: ${r.errors.join(" · ")} (${parts.join(", ")})` : `Checked: ${parts.join(", ")}.`;
}

export async function checkNow() {
  const v = await requireAdmin();
  const r = await runMarketUpdate("ADMIN");
  await audit(db(), actorOf(v), "MARKET_CHECK_RUN", "market_runs", null, null, r);
  revalidatePath("/admin", "layout");
  back(r.errors.length ? "err" : "ok", summary(r));
}

export async function approve(form: FormData) {
  const v = await requireAdmin();
  const all = str(form, "all") === "1";
  const list = ids(form);
  if (!all && !list.length) back("err", "Tick at least one value.");
  const n = await applyProposals(all ? "ALL" : list, v.userId, actorOf(v));
  revalidatePath("/admin", "layout");
  back("ok", `${n} market value${n === 1 ? "" : "s"} now live.`);
}

export async function dismiss(form: FormData) {
  const v = await requireAdmin();
  const all = str(form, "all") === "1";
  const list = ids(form);
  if (!all && !list.length) back("err", "Tick at least one value.");
  const n = await dismissProposals(all ? "ALL" : list, v.userId, actorOf(v));
  back("ok", `Dismissed ${n}. The same number won't be suggested again; a different one will.`);
}

export async function saveSource(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  const name = str(form, "name").slice(0, 80);
  const url = str(form, "url");
  const adjustPct = pct(str(form, "adjustPct")) ?? 0;
  const adjustCents = Math.round(Number(str(form, "adjustUsd").replace(/[$,]/g, "") || 0) * 100);
  const priority = Math.round(Number(str(form, "priority") || 100));
  const rowFilter = str(form, "rowFilter").slice(0, 60) || null;
  const enabled = str(form, "enabled") === "on";
  if (!name) back("err", "Give the source a name you'll recognise.");
  if (!Number.isFinite(adjustPct) || adjustPct < -0.9 || adjustPct > 1) back("err", "Offset % must be between -90 and 100.");
  if (!Number.isFinite(adjustCents) || Math.abs(adjustCents) > 100_000) back("err", "Dollar offset must be between -$1,000 and $1,000.");
  if (!Number.isFinite(priority)) back("err", "Priority must be a number.");
  if (url) {
    const problem = checkFeedUrl(url);
    if (problem) back("err", problem);
  } else if (!id) back("err", "Paste the link to the price page.");

  await transaction(async (tx) => {
    if (id) {
      const [before] = await tx<{ name: string; url: string }[]>`select name, url from app.market_sources where id = ${id}`;
      if (!before) throw new Error("Unknown source");
      await tx`update app.market_sources set name = ${name}, url = ${url || before.url}, enabled = ${enabled}, priority = ${priority},
        adjust_pct = ${adjustPct}, adjust_cents = ${adjustCents}, row_filter = ${rowFilter} where id = ${id}`;
      // The link may carry a paid token: the audit log only ever gets the masked form.
      await audit(tx, actorOf(v), "MARKET_SOURCE_UPDATED", "market_sources", id, { name: before.name, url: maskUrl(before.url) },
        { name, url: maskUrl(url || before.url), enabled, priority, adjustPct, adjustCents, rowFilter });
    } else {
      const [row] = await tx<{ id: string }[]>`insert into app.market_sources (name, url, enabled, priority, adjust_pct, adjust_cents, row_filter)
        values (${name}, ${url}, ${enabled}, ${priority}, ${adjustPct}, ${adjustCents}, ${rowFilter}) returning id`;
      await audit(tx, actorOf(v), "MARKET_SOURCE_ADDED", "market_sources", row.id, null, { name, url: maskUrl(url), enabled, priority, adjustPct, adjustCents, rowFilter });
    }
  });
  // Read it straight away so the result shows up on the page.
  const r = await runMarketUpdate("ADMIN");
  revalidatePath("/admin", "layout");
  back(r.errors.length ? "err" : "ok", `Source saved. ${summary(r)}`);
}

export async function deleteSource(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "id");
  await transaction(async (tx) => {
    const [before] = await tx<{ name: string; url: string }[]>`delete from app.market_sources where id = ${id} returning name, url`;
    if (before) await audit(tx, actorOf(v), "MARKET_SOURCE_DELETED", "market_sources", id, { name: before.name, url: maskUrl(before.url) }, null);
  });
  back("ok", "Source removed. Phones it priced fall back to the automatic estimate at the next check (as suggestions for you to approve).");
}

export async function saveSettings(form: FormData) {
  const v = await requireAdmin();
  const before = cleanFormulaSettings(await getSetting<unknown>("market_formula", null));
  const read = (prefix: string) => ({
    start: pct(str(form, `${prefix}start`)),
    annual: pct(str(form, `${prefix}annual`)),
    storageShare: pct(str(form, `${prefix}share`)),
    floor: pct(str(form, `${prefix}floor`)),
  });
  const def = cleanFormula(read("d_"), before.default);
  // Manufacturers shown on the form are set (or cleared) from it; any others keep what they had.
  const byManufacturer: Record<string, ReturnType<typeof cleanFormula>> = { ...before.byManufacturer };
  for (const slug of form.getAll("mfr").filter((x): x is string => typeof x === "string" && /^[a-z0-9-]{2,30}$/.test(x))) {
    if (str(form, `m_${slug}_own`) === "on") byManufacturer[slug] = cleanFormula(read(`m_${slug}_`), before.byManufacturer[slug] ?? def);
    else delete byManufacturer[slug];
  }
  const formula = { enabled: str(form, "formulaEnabled") === "on", default: def, byManufacturer };
  const rules = cleanRules({
    autoApply: str(form, "autoApply") === "on",
    maxAutoChangePct: pct(str(form, "maxAuto")),
    minChangePct: pct(str(form, "minPct")),
    minChangeCents: Math.round(Number(str(form, "minUsd") || 5) * 100),
  });
  const rulesBefore = await getSetting<unknown>("market_rules", null);
  await transaction(async (tx) => {
    await tx`insert into app.settings (key, value) values ('market_formula', ${tx.json(formula as never)}) on conflict (key) do update set value = excluded.value, updated_at = now()`;
    await tx`insert into app.settings (key, value) values ('market_rules', ${tx.json(rules as never)}) on conflict (key) do update set value = excluded.value, updated_at = now()`;
    await audit(tx, actorOf(v), "MARKET_SETTINGS_UPDATED", "settings", "market_formula", { formula: before, rules: rulesBefore }, { formula, rules });
  });
  back("ok", "Saved. The next check (nightly, or Check now) uses these numbers. Big changes still wait for your OK.");
}

/** Hand a value Brandon typed in back to the automatic system. */
export async function unlock(form: FormData) {
  const v = await requireAdmin();
  const id = str(form, "basisId");
  await transaction(async (tx) => {
    const [b] = await tx`update app.resale_basis set locked = false where id = ${id} and status <> 'RETIRED' returning id, amount_cents`;
    if (b) await audit(tx, actorOf(v), "MARKET_VALUE_UNLOCKED", "resale_basis", id, { locked: true }, { locked: false });
  });
  invalidateCatalog();
  back("ok", "Unlocked. The next check may suggest a new number for it; nothing changes until you approve.", `${PAGE}?view=values`);
}
