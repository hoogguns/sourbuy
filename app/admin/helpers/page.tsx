import { cookies } from "next/headers";
import { requireAdminPage } from "@/lib/auth";
import { getSetting } from "@/lib/data";
import { HELPER_COOKIE, HELPER_HEADER, checkHelperKey, helperSecret, rebuildHelperKey, type HelperKeyRecord } from "@/lib/helper-key";
import { Card, Flash, PageTitle, SubmitButton, Table, Td, btnGhost, inputCls } from "@/components/admin/ui";
import { createHelperKey, forgetThisDevice, revokeHelperKey } from "../_actions/helpers";

const day = (d: string | Date) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric" });

export default async function HelperKeysPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const secret = helperSecret();
  const records = (await getSetting<HelperKeyRecord[] | null>("helper_keys", [])) ?? [];
  const now = Date.now();
  const active = records.filter((r) => !r.revokedAt && new Date(r.expiresAt).getTime() > now);
  const ended = records.filter((r) => !active.includes(r)).slice(-10).reverse();
  const mine = secret ? checkHelperKey((await cookies()).get(HELPER_COOKIE)?.value, secret) : null;

  return (
    <div className="space-y-6">
      <PageTitle sub="Let your own devices and the AI assistants you trust skip the anti-scraping limits (the request throttle, the scripting-tool block and the quote caps). Everyone else still gets them.">
        Helper keys
      </PageTitle>
      <Flash ok={sp.ok} err={sp.err} />

      {!secret ? (
        <Card title="One-time setup">
          <p>Helper keys are signed with a secret that only the server knows. Create it on the server with this one line. It makes a random secret, saves it, and restarts the site; nobody ever sees or types it:</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-mist p-3 text-sm">echo &quot;HELPER_KEY_SECRET=$(openssl rand -hex 32)&quot; &gt;&gt; ~/sourbuy/.env.production &amp;&amp; bash ~/sourbuy/scripts/deploy/pull-deploy.sh --force</pre>
          <p className="mt-3 text-sm text-stone">Changing the secret later switches off every key at once, which is handy if one ever leaks.</p>
        </Card>
      ) : (
        <>
          <Card title="This device">
            {mine ? (
              <div className="flex flex-wrap items-center gap-3">
                <p>This browser is exempt until {day(mine.expiresAt)}.</p>
                <form action={forgetThisDevice}><SubmitButton className={btnGhost}>Stop exempting this browser</SubmitButton></form>
              </div>
            ) : (
              <form action={createHelperKey} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="kind" value="device" />
                <label className="grow">
                  <span className="mb-1 block text-sm font-semibold">Name this device</span>
                  <input name="label" placeholder="e.g. My iPhone" maxLength={60} className={inputCls} />
                </label>
                <SubmitButton>Exempt this device for 6 months</SubmitButton>
              </form>
            )}
            <p className="mt-3 text-sm text-stone">Signed in as admin, your quotes are never capped anyway. This also covers this browser when you&rsquo;re signed out, and an AI assistant working in this same browser.</p>
          </Card>

          <Card title="Give an AI assistant a key">
            <form action={createHelperKey} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="kind" value="assistant" />
              <label className="grow">
                <span className="mb-1 block text-sm font-semibold">Who it&rsquo;s for</span>
                <input name="label" required placeholder="e.g. Claude, November" maxLength={60} className={inputCls} />
              </label>
              <label>
                <span className="mb-1 block text-sm font-semibold">Lasts</span>
                <select name="days" defaultValue="7" className={inputCls}>
                  <option value="1">1 day</option>
                  <option value="7">1 week</option>
                  <option value="30">30 days</option>
                  <option value="90">90 days</option>
                </select>
              </label>
              <SubmitButton>Create key</SubmitButton>
            </form>
            <div className="mt-4 rounded-xl bg-lemon p-4 text-sm">
              <p className="font-bold text-forest">How the assistant uses it</p>
              <p className="mt-1">Tell it: &ldquo;Send the header <code className="font-mono">{HELPER_HEADER}: &lt;key&gt;</code> with every request to sourbuy.com.&rdquo; Or, if it works in a browser, have it open <code className="font-mono">sourbuy.com/helper</code> once and paste the key.</p>
              <p className="mt-2">Short keys are safest. Revoking stops quotes right away; the key&rsquo;s other perks (no throttle) end on its expiry date.</p>
            </div>
          </Card>

          <Card title={`Active keys (${active.length})`}>
            {active.length === 0 ? (
              <p className="text-stone">None yet.</p>
            ) : (
              <Table head={["Name", "Kind", "Expires", "Key", ""]}>
                {active.map((r) => (
                  <tr key={r.id}>
                    <Td className="font-semibold">{r.label}{mine?.id === r.id && <span className="block text-xs text-stone">this browser</span>}</Td>
                    <Td>{r.kind === "device" ? "Device" : "AI assistant"}</Td>
                    <Td>{day(r.expiresAt)}</Td>
                    <Td>
                      <details>
                        <summary className="tap inline-flex cursor-pointer items-center font-semibold text-forest underline">Show</summary>
                        <input readOnly value={rebuildHelperKey(secret, r.id, r.expiresAt)} aria-label={`Key for ${r.label}`}
                          className={`${inputCls} mt-2 w-72 max-w-full font-mono text-xs`} />
                      </details>
                    </Td>
                    <Td>
                      <form action={revokeHelperKey}>
                        <input type="hidden" name="id" value={r.id} />
                        <SubmitButton className={btnGhost} confirm={`Switch off the key for “${r.label}”?`}>Revoke</SubmitButton>
                      </form>
                    </Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          {ended.length > 0 && (
            <Card title="Ended recently">
              <ul className="space-y-1 text-sm text-stone">
                {ended.map((r) => <li key={r.id}>{r.label}: {r.revokedAt ? `revoked ${day(r.revokedAt)}` : `expired ${day(r.expiresAt)}`}</li>)}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
