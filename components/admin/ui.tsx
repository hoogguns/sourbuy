import Link from "next/link";
import { SubmitButton } from "./SubmitButton";

export { SubmitButton };

export function PageTitle({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-forest">{children}</h1>
      {sub && <p className="mt-1 max-w-3xl text-ink/70">{sub}</p>}
    </div>
  );
}

export function Card({ children, title, className = "" }: { children: React.ReactNode; title?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-card)] border border-forest/10 bg-white p-5 ${className}`}>
      {title && <h2 className="mb-3 text-lg font-extrabold text-forest">{title}</h2>}
      {children}
    </section>
  );
}

/** ?ok= / ?err= flash messages that server actions redirect back with. */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return (
    <p role={err ? "alert" : "status"} className={`mb-4 rounded-xl p-3 font-semibold ${err ? "bg-sour/10 text-sour" : "bg-lime/60 text-forest"}`}>
      {err ?? ok}
    </p>
  );
}

/** Wide tables scroll inside their card instead of pushing the page sideways. */
export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-forest/15 text-xs uppercase tracking-wide text-stone">
            {head.map((h, i) => <th key={i} className="px-2 py-2 font-bold">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-forest/10">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className = "" }: { children?: React.ReactNode; className?: string }) => <td className={`px-2 py-2 align-top ${className}`}>{children}</td>;

const PILL: Record<string, string> = {
  NEW: "bg-sour text-white", NEEDS_INFO: "bg-lemon text-forest", IN_REVIEW: "bg-lemon text-forest", APPROVED: "bg-lime text-forest",
  DECLINED: "bg-mist text-stone", CLOSED: "bg-mist text-stone", PENDING_REVIEW: "bg-lemon text-forest", RETIRED: "bg-mist text-stone",
  PUBLISHED: "bg-lime text-forest", DRAFT: "bg-lemon text-forest", LISTED: "bg-lime text-forest", SOLD: "bg-forest text-lime",
  TEST_NO_PAYMENT: "bg-mist text-stone", PAID: "bg-lime text-forest", CANCELLED: "bg-mist text-stone", OFFERED: "bg-lime text-forest",
  MANUAL_REVIEW: "bg-lemon text-forest", NO_OFFER: "bg-mist text-stone",
};
export function Pill({ s }: { s: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${PILL[s] ?? "bg-mist text-forest"}`}>{s.replace(/_/g, " ").toLowerCase()}</span>;
}

export const inputCls = "w-full rounded-xl border-2 border-forest/20 bg-white px-3 py-2 outline-none focus:border-forest";
export const btnCls = "tap inline-flex items-center justify-center rounded-full bg-forest px-4 font-bold text-lime disabled:opacity-50";
export const btnGhost = "tap inline-flex items-center justify-center rounded-full border-2 border-forest px-4 font-bold text-forest";

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <span className="mt-1 block">{children}</span>
      {hint && <span className="mt-1 block text-xs text-stone">{hint}</span>}
    </label>
  );
}

export function SearchBox({ action, q, placeholder, children }: { action: string; q?: string; placeholder: string; children?: React.ReactNode }) {
  return (
    <form action={action} className="mb-4 flex flex-wrap gap-2">
      <input name="q" defaultValue={q} placeholder={placeholder} className={`${inputCls} max-w-md flex-1`} aria-label="Search" />
      {children}
      <button className={btnGhost}>Search</button>
    </form>
  );
}

export function Pager({ base, page, more }: { base: string; page: number; more: boolean }) {
  const sep = base.includes("?") ? "&" : "?";
  return (
    <div className="mt-4 flex gap-3">
      {page > 1 && <Link className={btnGhost} href={`${base}${sep}page=${page - 1}`}>← Newer</Link>}
      {more && <Link className={btnGhost} href={`${base}${sep}page=${page + 1}`}>Older →</Link>}
    </div>
  );
}
