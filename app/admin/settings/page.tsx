import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/auth";
import { Card, Field, Flash, PageTitle, SubmitButton, inputCls } from "@/components/admin/ui";
import { saveSetting } from "../_actions/ops";

const HELP: Record<string, string> = {
  require_approved_resale_basis: "true = a phone only gets an instant offer once you've approved its market value (recommended).",
  challenge_target_response_hours: "The response time we promise on price challenges.",
  retention_days: "How long we keep drafts, unconverted contact details, analytics and photos.",
  retail_shipping_cents: "Flat store shipping charge in cents (0 = free shipping).",
  retail_store_open: "Informational for now; the store is reachable only through its secret address either way.",
  admin_email: "For reference only — admin access is tied to your account ID, not this email.",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const rows = await db()<{ key: string; value: unknown; updated_at: Date }[]>`select key, value, updated_at from app.settings order by key`;
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle sub='Site-wide switches stored in the database. Values are JSON: true/false, numbers, "text in quotes", or {"objects": 1}.'>Settings</PageTitle>
      <Flash ok={sp.ok} err={sp.err} />
      {rows.map((r) => (
        <form key={r.key} action={saveSetting}>
          <Card>
            <input type="hidden" name="key" value={r.key} />
            <Field label={r.key} hint={HELP[r.key]}>
              <textarea name="value" rows={JSON.stringify(r.value).length > 60 ? 4 : 1} defaultValue={JSON.stringify(r.value, null, JSON.stringify(r.value).length > 60 ? 2 : 0)}
                className={`${inputCls} font-mono text-sm`} readOnly={r.key === "admin_email"} />
            </Field>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-xs text-stone">Updated {r.updated_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</span>
              {r.key !== "admin_email" && <SubmitButton>Save</SubmitButton>}
            </div>
          </Card>
        </form>
      ))}
      <form action={saveSetting}>
        <Card title="Add a setting">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><input name="key" pattern="[a-z0-9_]{2,60}" required className={inputCls} /></Field>
            <Field label="Value (JSON)"><input name="value" required className={`${inputCls} font-mono`} /></Field>
          </div>
          <div className="mt-3"><SubmitButton>Add</SubmitButton></div>
        </Card>
      </form>
    </div>
  );
}
