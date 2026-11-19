import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Never refresh the whole site from an admin action.
 *
 * revalidatePath("/", "layout") marks every page stale, including the content pages built from app/[slug]
 * (About, FAQ, How it works, Same-day Utah, the city pages…). Those use dynamicParams = false, and Next.js
 * then can't rebuild them: from that moment the live server answers 404 for all of them until it restarts
 * (log line "Internal: NoFallbackError"). That's what took the footer links down on 2026-11-19 after
 * "Check now" in Admin → Market values.
 *
 * No public page reads prices while it's built (the quote wizard asks /api/catalog live), so admin actions
 * only need to refresh the admin pages: revalidatePath("/admin", "layout").
 */
const root = fileURLToPath(new URL("..", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

test('nothing calls revalidatePath("/") (it 404s every app/[slug] page until a restart)', () => {
  const offenders = ["app", "lib", "components"]
    .flatMap((d) => sourceFiles(join(root, d)))
    .flatMap((f) =>
      readFileSync(f, "utf8").split("\n")
        .map((line, i) => ({ line, at: `${f.slice(root.length)}:${i + 1}` }))
        .filter(({ line }) => /revalidatePath\(\s*["'`]\/["'`]/.test(line))
        .map(({ at }) => at),
    );
  assert.deepEqual(offenders, [], `Use revalidatePath("/admin", "layout") instead: ${offenders.join(", ")}`);
});

test("the content pages still opt out of unknown slugs (the reason the rule above exists)", () => {
  const page = readFileSync(join(root, "app/[slug]/page.tsx"), "utf8");
  assert.match(page, /export const dynamicParams = false/);
});
