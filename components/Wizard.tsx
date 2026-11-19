"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  FOLLOW_UPS, REGIONS, REGION_DEFECTS, SCREEN_ISSUES, SCREEN_ISSUES_KEY, UI_DEFECTS,
  damageIncomplete, damageToEngine, migrateLegacy, regionsFor, type RegionId, type UiDefect,
} from "@/lib/damage";
import { DefectGlyph, PhoneDiagram } from "./PhoneDiagram";

type Model = {
  slug: string; manufacturer?: string; name: string; generation: string; quotingEnabled: boolean; storage: number[]; colors: string[];
  /** "phone" when missing; tablets also carry family (picked first) and connectivity (Wi-Fi models skip the carrier questions) */
  category?: string; family?: string; connectivity?: "WIFI" | "CELLULAR";
};
type Answers = {
  zip?: string;
  eligibility?: { sameDayEligible: boolean; city?: string } | null;
  category?: string;
  manufacturer?: string;
  /** tablets: the family picked on the model step ("iPad Air 11-inch (M3)"); modelSlug is then its Wi-Fi or cellular version */
  family?: string;
  modelSlug?: string;
  storageGb?: number;
  color?: string;
  originalCarrier?: string;
  lockStatus?: string;
  financing?: string;
  battery?: string;
  condition?: string; // EXCELLENT | GREAT | GOOD | FAIR | EXCEPT
  restCondition?: string;
  defects?: string[];
  /** follow-up answers for the damage step, keyed like "crack.display" */
  f?: Record<string, string>;
  /** iteration-2 drafts kept crack answers here; migrateLegacy() carries them into f */
  display?: string;
  touch?: string;
  marks?: string;
  /** came in from the model search: ask for the ZIP at the end instead of first */
  zipLast?: boolean;
};

const gbLabel = (gb: number) => (gb >= 1024 ? `${gb / 1024}TB` : `${gb}GB`);

/** Where to find things on each brand's phones. "Not sure" is always an answer, so these only need to help. */
const HINTS = {
  apple: {
    noun: "iPhone", thing: "phone", search: "Search, e.g. 14 Pro",
    model: "Not sure? Settings → General → About shows the model name.",
    storage: "Settings → General → About → Capacity",
    lock: "Settings → General → About → Carrier Lock says ‘No SIM restrictions’ when it's unlocked.",
    battery: "Settings → Battery → Battery Health. Your battery's tired? We get it.",
    unlocked: "Bought unlocked (Apple, Best Buy unlocked…)",
  },
  samsung: {
    noun: "Galaxy", thing: "phone", search: "Search, e.g. S24 Ultra",
    model: "Not sure? Settings → About phone shows the model name.",
    storage: "Settings → Device care (or Battery and device care) → Storage",
    lock: "Not sure? Pick “I'm not sure” and we'll check it at inspection.",
    battery: "Samsung Members app → Diagnostics → Battery status. No percentage there? Pick “I'm not sure”.",
    unlocked: "Bought unlocked (Samsung, Best Buy unlocked…)",
  },
  ipad: {
    noun: "iPad", thing: "iPad", search: "Search, e.g. Air 11-inch",
    model: "Not sure? Settings → General → About shows the model name.",
    storage: "Settings → General → About → Capacity",
    lock: "Settings → General → About → Carrier Lock says ‘No SIM restrictions’ when it's unlocked.",
    battery: "Only some newer iPads show a battery percentage (Settings → Battery → Battery Health). Not there? Pick “I'm not sure”.",
    unlocked: "Bought unlocked (Apple, Best Buy unlocked…)",
  },
  galaxyTab: {
    noun: "Galaxy Tab", thing: "tablet", search: "Search, e.g. S9 FE",
    model: "Not sure? Settings → About tablet shows the model name.",
    storage: "Settings → Device care (or Battery and device care) → Storage",
    lock: "Not sure? Pick “I'm not sure” and we'll check it at inspection.",
    battery: "Samsung Members app → Diagnostics → Battery status. No percentage there? Pick “I'm not sure”.",
    unlocked: "Bought unlocked (Samsung, Best Buy unlocked…)",
  },
} as const;
const hintsFor = (manufacturer?: string, category?: string) =>
  category === "tablet" ? HINTS[manufacturer === "samsung" ? "galaxyTab" : "ipad"] : HINTS[manufacturer === "samsung" ? "samsung" : "apple"];
const categoryOf = (m: Model) => m.category ?? "phone";
/** The Wi-Fi and cellular versions of the tablet family the customer picked (one entry when there's only one). */
const familyOptions = (models: Model[] | null, a: Answers) =>
  a.category === "tablet" && a.family ? (models ?? []).filter((m) => categoryOf(m) === "tablet" && m.family === a.family && (m.manufacturer ?? "apple") === a.manufacturer) : [];

const CARRIERS: [string, string][] = [
  ["UNLOCKED", "Bought unlocked"], ["ATT", "AT&T"], ["VERIZON", "Verizon"], ["TMOBILE", "T-Mobile"],
  ["USCELLULAR", "US Cellular"], ["OTHER", "Another carrier"], ["UNKNOWN", "Not sure"],
];
const BATTERY: [string, string][] = [
  ["100", "100%"], ["96_99", "96–99%"], ["94_95", "94–95%"], ["90_93", "90–93%"], ["85_89", "85–89%"], ["BELOW_85", "Below 85% (or ‘Service’)"], ["UNKNOWN", "I'm not sure"],
];
const CONDITIONS: [string, string, string][] = [
  ["EXCELLENT", "Excellent", "Looks close to new"],
  ["GREAT", "Great", "Light, normal use marks"],
  ["GOOD", "Good", "Visible scratches or scuffs; everything works"],
  ["FAIR", "Fair", "Heavy wear or small dings; everything works"],
];

type StepId = "zip" | "category" | "manufacturer" | "model" | "connectivity" | "storage" | "color" | "carrier" | "lock" | "financing" | "battery" | "condition" | "damage" | "review";

function stepsFor(a: Answers, models: Model[] | null): StepId[] {
  const s: StepId[] = a.zipLast ? [] : ["zip"];
  s.push("category", "manufacturer", "model");
  if (familyOptions(models, a).length > 1) s.push("connectivity");
  s.push("storage", "color");
  // A Wi-Fi-only tablet has no carrier to ask about.
  if (models?.find((m) => m.slug === a.modelSlug)?.connectivity !== "WIFI") {
    s.push("carrier");
    if (a.originalCarrier !== "UNLOCKED") s.push("lock");
  }
  s.push("financing", "battery", "condition");
  if (a.condition === "EXCEPT") s.push("damage");
  if (a.zipLast) s.push("zip");
  s.push("review");
  return s;
}

function Option({ selected, onClick, title, sub }: { selected?: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={`tap w-full rounded-2xl border-2 px-5 py-4 text-left transition ${selected ? "border-forest bg-lime" : "border-forest/15 bg-white hover:border-forest/40"}`}>
      <span className="block text-lg font-bold text-ink">{title}</span>
      {sub && <span className="mt-0.5 block text-sm text-ink/70">{sub}</span>}
    </button>
  );
}

function Choice({ label, value, onChange, choices = [["YES", "Yes"], ["NO", "No"], ["UNSURE", "Not sure"]] }: { label: string; value?: string; onChange: (v: string) => void; choices?: readonly (readonly [string, string])[] }) {
  return (
    <fieldset className="mt-4">
      <legend className="font-semibold">{label}</legend>
      <div className={`mt-2 grid gap-2 ${choices.length > 3 ? "grid-cols-2" : "grid-cols-3"}`}>
        {choices.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`tap rounded-xl border-2 px-2 py-2 text-sm font-semibold ${value === v ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>{l}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Heading({ children, sub, focusKey }: { children: React.ReactNode; sub?: React.ReactNode; focusKey: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Move focus to the question on each step so screen readers announce it.
  useEffect(() => { ref.current?.focus(); }, [focusKey]);
  return (
    <>
      <h1 ref={ref} tabIndex={-1} className="text-3xl font-extrabold leading-tight tracking-tight text-forest outline-none sm:text-4xl">{children}</h1>
      {sub && <p className="mt-2 text-ink/70">{sub}</p>}
    </>
  );
}

/** Skeleton that matches the real step's shape, so nothing jumps when it loads. */
export function WizardSkeleton() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-6" aria-busy="true" aria-label="Loading your quote">
      <div className="h-2 w-full rounded-full bg-mist" />
      <div className="mt-3 h-4 w-24 animate-pulse rounded bg-mist" />
      <div className="mt-6 h-9 w-3/4 animate-pulse rounded-xl bg-mist" />
      <div className="mt-3 h-5 w-full animate-pulse rounded bg-mist" />
      <div className="mt-6 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-mist" />)}</div>
    </div>
  );
}

export function Wizard({ initialModel, initialStorage }: { initialModel?: string; initialStorage?: number }) {
  const router = useRouter();
  const [models, setModels] = useState<Model[] | null>(null);
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState<StepId>("zip");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [region, setRegion] = useState<RegionId>("front");
  const saveTimer = useRef<number | undefined>(undefined);
  const deepLinked = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then((d) => setModels(d.models)).catch(() => setError("Couldn't load the phone list. Refresh to try again."));
    fetch("/api/draft").then((r) => r.json()).then((d) => {
      if (d?.answers && Object.keys(d.answers).length) setA({ ...d.answers, f: migrateLegacy(d.answers) });
      if (d?.step) setStep(d.step);
    }).catch(() => {}).finally(() => setLoaded(true));
  }, []);

  // Arrived from the model search (/sell?model=…&storage=…): skip straight to the first unanswered device question.
  useEffect(() => {
    if (!loaded || !models || deepLinked.current || !initialModel) return;
    deepLinked.current = true;
    const m = models.find((x) => x.slug === initialModel);
    if (!m) return;
    const storageGb = initialStorage && m.storage.includes(initialStorage) ? initialStorage : undefined;
    setA((prev) => ({ zip: prev.zip, category: categoryOf(m), manufacturer: m.manufacturer ?? "apple", family: m.family, modelSlug: m.slug, storageGb, zipLast: true }));
    setStep(storageGb ? "color" : "storage");
    router.replace("/sell", { scroll: false });
  }, [loaded, models, initialModel, initialStorage, router]);

  // Let consented analytics know which step we're on (step names only, never answers).
  useEffect(() => {
    if (loaded) window.dispatchEvent(new CustomEvent("sb:step", { detail: step }));
  }, [step, loaded]);

  // Autosave to the server-side draft (debounced).
  useEffect(() => {
    if (!loaded) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const { display: _d, touch: _t, marks: _m, ...answers } = a;
      fetch("/api/draft", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers, step }) }).catch(() => {});
    }, 400);
  }, [a, step, loaded]);

  const steps = stepsFor(a, models);
  const idx = Math.max(0, steps.indexOf(step));
  const model = models?.find((m) => m.slug === a.modelSlug);
  const set = (patch: Partial<Answers>) => setA((prev) => ({ ...prev, ...patch }));
  const setF = (key: string, v: string) => setA((prev) => ({ ...prev, f: { ...(prev.f ?? {}), [key]: v } }));
  const go = (next: StepId) => { setError(null); setStep(next); window.scrollTo({ top: 0 }); };
  const nextStep = (patch: Partial<Answers> = {}) => {
    const merged = { ...a, ...patch };
    setA(merged);
    const seq = stepsFor(merged, models);
    go(seq[Math.min(seq.indexOf(step) + 1, seq.length - 1)]);
  };
  const back = () => { if (idx > 0) go(steps[idx - 1]); };

  const h = hintsFor(a.manufacturer, a.category);
  const tablet = a.category === "tablet";
  const hasSamsung = !!models?.some((m) => m.manufacturer === "samsung" && categoryOf(m) === (a.category ?? "phone"));
  const hasSamsungPhones = !!models?.some((m) => m.manufacturer === "samsung" && categoryOf(m) === "phone");
  const hasTablets = !!models?.some((m) => categoryOf(m) === "tablet");
  const hasGalaxyTabs = !!models?.some((m) => m.manufacturer === "samsung" && categoryOf(m) === "tablet");
  const grouped = useMemo(() => {
    const brand = a.manufacturer === "samsung" ? "samsung" : "apple";
    const category = a.category ?? "phone";
    const q = filter.toLowerCase();
    const seen = new Set<string>();
    const list = (models ?? []).filter((m) => {
      if ((m.manufacturer ?? "apple") !== brand || categoryOf(m) !== category) return false;
      // A tablet is listed once by family; its Wi-Fi and cellular versions are the next question.
      const label = m.family ?? m.name;
      if (!label.toLowerCase().includes(q) || seen.has(label)) return false;
      seen.add(label);
      return true;
    });
    const out = new Map<string, Model[]>();
    for (const m of list) out.set(m.generation, [...(out.get(m.generation) ?? []), m]);
    return [...out.entries()];
  }, [models, filter, a.manufacturer, a.category]);
  const options = familyOptions(models, a);
  const pickCategory = (category: string) =>
    nextStep(category === a.category ? {} : { category, manufacturer: undefined, family: undefined, modelSlug: undefined, storageGb: undefined, color: undefined });
  const pickModel = (m: Model) => {
    if (!tablet) return nextStep({ modelSlug: m.slug, storageGb: undefined, color: undefined });
    const versions = familyOptions(models, { ...a, family: m.family });
    // One version: that's the model. Two: keep the one already picked (going back and forward), else ask.
    const keep = versions.some((v) => v.slug === a.modelSlug) ? a.modelSlug : undefined;
    nextStep({ family: m.family, modelSlug: versions.length === 1 ? versions[0].slug : keep, storageGb: undefined, color: undefined });
  };

  const defects = a.defects ?? [];
  const damage = { defects, f: a.f ?? {} };
  const damaged = useMemo(() => new Set(defects.flatMap((d) => (d in UI_DEFECTS ? regionsFor(d as UiDefect) : []))), [defects]);
  const toggleDefect = (code: string) => set({ defects: defects.includes(code) ? defects.filter((d) => d !== code) : [...defects, code] });
  const pickRegion = (r: RegionId) => {
    setRegion(r);
    // On small phones the checklist sits below the drawing; bring it into view.
    window.requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  async function checkZip() {
    const zip = (a.zip ?? "").trim();
    if (!/^\d{5}$/.test(zip)) return setError("Enter a 5-digit ZIP code.");
    setBusy(true);
    try {
      const r = await fetch(`/api/eligibility?zip=${zip}`);
      const d = await r.json();
      if (!r.ok) return setError(d.error ?? "Something went wrong.");
      nextStep({ eligibility: { sameDayEligible: d.sameDayEligible, city: d.city } });
    } catch {
      setError("Network hiccup — try again.");
    } finally { setBusy(false); }
  }

  async function submit() {
    setBusy(true); setError(null);
    try {
      const dmg = a.condition === "EXCEPT" ? damageToEngine(damage) : { defects: [], followUps: {}, restricted: false };
      const body = {
        zip: a.zip, modelSlug: a.modelSlug, storageGb: a.storageGb, color: a.color,
        // A Wi-Fi-only tablet was never tied to a carrier.
        originalCarrier: model?.connectivity === "WIFI" ? "UNLOCKED" : a.originalCarrier,
        lockStatus: model?.connectivity === "WIFI" || a.originalCarrier === "UNLOCKED" ? "UNLOCKED" : a.lockStatus,
        financing: dmg.restricted ? "RESTRICTED" : a.financing, battery: a.battery,
        condition: a.condition === "EXCEPT" ? a.restCondition ?? "GREAT" : a.condition,
        defects: dmg.defects,
        followUps: dmg.followUps,
      };
      const r = await fetch("/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) return setError(d.error ?? "We couldn't build that quote.");
      router.push(`/quote/${d.token}`);
    } catch {
      setError("Network hiccup. Your answers are saved — try again.");
    } finally { setBusy(false); }
  }

  if (!loaded) return <WizardSkeleton />;

  const regionMeta = REGIONS.find((r) => r.id === region)!;
  const damageProblem = damageIncomplete(damage);

  return (
    <div className="mx-auto max-w-xl px-4 pb-40 pt-6">
      <div className="mb-6">
        <div className="h-2 w-full overflow-hidden rounded-full bg-mist" role="progressbar" aria-label="Quote progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={idx + 1}>
          <div className="h-full rounded-full bg-forest transition-all" style={{ width: `${((idx + 1) / steps.length) * 100}%` }} />
        </div>
        <p className="mt-2 text-sm font-semibold text-stone">Step {idx + 1} of {steps.length}</p>
      </div>

      {step === "zip" && (
        <section>
          <Heading focusKey={step} sub="We use it to check same-day options. Mail-in works everywhere in the US.">What&rsquo;s your ZIP code?</Heading>
          <label htmlFor="zip" className="sr-only">ZIP code</label>
          <input id="zip" inputMode="numeric" autoComplete="postal-code" pattern="[0-9]*" maxLength={5} value={a.zip ?? ""}
            onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })}
            onKeyDown={(e) => { if (e.key === "Enter") checkZip(); }}
            className="mt-6 w-full rounded-2xl border-2 border-forest/20 bg-white px-5 py-4 text-3xl font-bold tracking-widest outline-none focus:border-forest" placeholder="84401" />
        </section>
      )}

      {step === "category" && (
        <section>
          <Heading focusKey={step} sub={a.zipLast ? undefined : a.eligibility?.sameDayEligible ? `Good news: same-day options may be available around ${a.eligibility.city}.` : "Mail-in is available for your ZIP."}>What are you selling?</Heading>
          <div className="mt-6 grid gap-3">
            <Option title="Phone" sub={hasSamsungPhones ? "iPhones and Galaxy S phones get an instant offer" : "iPhones get an instant offer"} selected={a.category === "phone"} onClick={() => pickCategory("phone")} />
            {hasTablets && (
              <Option title="Tablet" sub={hasGalaxyTabs ? "iPads and Galaxy Tabs get an instant offer" : "iPads get an instant offer"} selected={a.category === "tablet"} onClick={() => pickCategory("tablet")} />
            )}
            {(hasTablets ? [["watch", "Watch"], ["laptop", "Laptop"]] : [["tablet", "Tablet"], ["watch", "Watch"], ["laptop", "Laptop"]]).map(([v, l]) => (
              <Option key={v} title={l} sub="Human quote — we'll price it by hand" selected={a.category === v} onClick={() => set({ category: v })} />
            ))}
          </div>
          {a.category && a.category !== "phone" && !(tablet && hasTablets) && (
            <div className="mt-6 rounded-2xl bg-lemon p-5">
              <p className="font-bold text-forest">We don&rsquo;t have automatic pricing for {a.category}s yet.</p>
              <p className="mt-1 text-ink/80">Rather than show a made-up number, we&rsquo;ll quote it by hand.</p>
              <Link href={`/contact?topic=${a.category}`} className="tap mt-3 inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Request a manual quote</Link>
            </div>
          )}
        </section>
      )}

      {step === "manufacturer" && (
        <section>
          <Heading focusKey={step}>Who made it?</Heading>
          <div className="mt-6 grid gap-3">
            <Option title="Apple" sub={tablet ? "iPad" : "iPhone"} selected={a.manufacturer === "apple"} onClick={() => nextStep(a.manufacturer === "apple" ? {} : { manufacturer: "apple", family: undefined, modelSlug: undefined })} />
            {hasSamsung && (
              <Option title="Samsung" sub={tablet ? "Galaxy Tab (2022 and newer)" : "Galaxy S series (S21 and newer)"} selected={a.manufacturer === "samsung"} onClick={() => nextStep(a.manufacturer === "samsung" ? {} : { manufacturer: "samsung", family: undefined, modelSlug: undefined })} />
            )}
            <Option title="Someone else"
              sub={tablet ? "Lenovo, Amazon Fire, Microsoft Surface — human quote for now" : hasSamsung ? "Google, Motorola, other Galaxy models — human quote for now" : "Samsung, Google, and friends — human quote for now"}
              selected={a.manufacturer === "other"} onClick={() => set({ manufacturer: "other" })} />
          </div>
          {a.manufacturer === "other" && (
            <Link href={`/contact?topic=other-${tablet ? "tablet" : "phone"}`} className="tap mt-6 inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Request a manual quote</Link>
          )}
        </section>
      )}

      {step === "model" && (
        <section>
          <Heading focusKey={step} sub={h.model}>Which {h.noun}?</Heading>
          <label htmlFor="mf" className="sr-only">Search models</label>
          <input id="mf" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={h.search}
            className="mt-6 w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-lg outline-none focus:border-forest" />
          {!models && <div className="mt-6 space-y-2" aria-label={`Loading ${tablet ? "tablets" : "phones"}`}>{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-mist" />)}</div>}
          {models && models.length === 0 && (
            <p className="mt-6 rounded-2xl bg-lemon p-5 text-ink/80">We&rsquo;re updating our prices right now. Check back shortly, or <Link href="/contact" className="font-bold underline">ask for a human quote</Link>.</p>
          )}
          <div className="mt-4 space-y-5">
            {grouped.map(([gen, list]) => (
              <div key={gen}>
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-stone">{tablet ? gen : gen === "SE" ? "iPhone SE" : `${h.noun} ${gen} family`}</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((m) => (
                    <Option key={m.slug} title={m.family ?? m.name} selected={tablet ? a.family === m.family : a.modelSlug === m.slug} onClick={() => pickModel(m)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-ink/70">Don&rsquo;t see yours? <Link href={`/contact?topic=other-${tablet ? (a.manufacturer === "samsung" ? "galaxy-tab" : "ipad") : a.manufacturer === "samsung" ? "galaxy" : "iphone"}`} className="font-bold text-forest underline">Get a human quote</Link> — we&rsquo;d rather price it by hand than guess.</p>
        </section>
      )}

      {step === "connectivity" && (
        <section>
          <Heading focusKey={step} sub={`${a.family ?? ""}. A cellular one has a SIM tray or eSIM, and shows “Cellular Data” in Settings.`}>
            Wi-Fi only, or {a.manufacturer === "samsung" ? "Wi-Fi + 5G" : "Wi-Fi + Cellular"}?
          </Heading>
          <div className="mt-6 grid gap-3">
            {options.map((m) => (
              <Option key={m.slug} selected={a.modelSlug === m.slug} onClick={() => nextStep({ modelSlug: m.slug, storageGb: undefined, color: undefined })}
                title={m.connectivity === "CELLULAR" ? (m.manufacturer === "samsung" ? "Wi-Fi + 5G" : "Wi-Fi + Cellular") : "Wi-Fi only"}
                sub={m.connectivity === "CELLULAR" ? "Works on a carrier's network" : "No SIM, no cellular service"} />
            ))}
          </div>
        </section>
      )}

      {step === "storage" && model && (
        <section>
          <Heading focusKey={step} sub={h.storage}>How much storage?</Heading>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {model.storage.map((gb) => <Option key={gb} title={gbLabel(gb)} selected={a.storageGb === gb} onClick={() => nextStep({ storageGb: gb })} />)}
          </div>
        </section>
      )}

      {step === "color" && model && (
        <section>
          <Heading focusKey={step} sub={a.zipLast && a.storageGb ? `${model.name} · ${gbLabel(a.storageGb)}` : undefined}>What color is it?</Heading>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {model.colors.map((c) => <Option key={c} title={c} selected={a.color === c} onClick={() => nextStep({ color: c })} />)}
          </div>
        </section>
      )}

      {step === "carrier" && (
        <section>
          <Heading focusKey={step} sub="Where it was originally bought or activated.">Which carrier did it come from?</Heading>
          <div className="mt-6 grid gap-3">
            {CARRIERS.map(([v, l]) => <Option key={v} title={v === "UNLOCKED" ? h.unlocked : l} selected={a.originalCarrier === v} onClick={() => nextStep({ originalCarrier: v })} />)}
          </div>
        </section>
      )}

      {step === "lock" && (
        <section>
          <Heading focusKey={step} sub={h.lock}>Is it unlocked now?</Heading>
          <div className="mt-6 grid gap-3">
            <Option title="Yes, unlocked" sub="No SIM restrictions" selected={a.lockStatus === "UNLOCKED"} onClick={() => nextStep({ lockStatus: "UNLOCKED" })} />
            <Option title="Still locked to the carrier" selected={a.lockStatus === "LOCKED"} onClick={() => nextStep({ lockStatus: "LOCKED" })} />
            <Option title="I'm not sure" sub="We'll check at inspection" selected={a.lockStatus === "UNKNOWN"} onClick={() => nextStep({ lockStatus: "UNKNOWN" })} />
          </div>
        </section>
      )}

      {step === "financing" && (
        <section>
          <Heading focusKey={step} sub="We can still quote it — this only affects when we can complete the purchase.">Is the {h.thing} paid off?</Heading>
          <div className="mt-6 grid gap-3">
            <Option title="Yes, it's paid off" selected={a.financing === "PAID_OFF"} onClick={() => nextStep({ financing: "PAID_OFF" })} />
            <Option title="Still paying it off" selected={a.financing === "FINANCED"} onClick={() => nextStep({ financing: "FINANCED" })} />
            <Option title="I'm not sure" selected={a.financing === "UNKNOWN"} onClick={() => nextStep({ financing: "UNKNOWN" })} />
            <Option title="It's been reported lost, stolen, or blocked" sub="We can't buy these, but thanks for telling us" selected={a.financing === "RESTRICTED"} onClick={() => nextStep({ financing: "RESTRICTED" })} />
          </div>
        </section>
      )}

      {step === "battery" && (
        <section>
          <Heading focusKey={step} sub={h.battery}>What&rsquo;s the battery health?</Heading>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {BATTERY.map(([v, l]) => <Option key={v} title={l} selected={a.battery === v} onClick={() => nextStep({ battery: v })} />)}
          </div>
        </section>
      )}

      {step === "condition" && (
        <section>
          <Heading focusKey={step} sub="Be honest — if it's in better shape than you say, we'll raise the offer.">How does it look and work?</Heading>
          <div className="mt-6 grid gap-3">
            <button type="button" onClick={() => nextStep({ condition: "EXCEPT" })} aria-pressed={a.condition === "EXCEPT"}
              className={`tap w-full rounded-2xl border-2 px-5 py-5 text-left ${a.condition === "EXCEPT" ? "border-forest bg-lime" : "border-forest bg-lemon"}`}>
              <span className="block text-lg font-extrabold text-forest">My {h.thing} is in great shape… except for one little thing.</span>
              <span className="mt-1 block text-sm text-ink/75">Cracked glass, a bad port, a dinged corner — tell us exactly what&rsquo;s up.</span>
            </button>
            {CONDITIONS.map(([v, t, s]) => <Option key={v} title={t} sub={s} selected={a.condition === v} onClick={() => nextStep({ condition: v, defects: [] })} />)}
          </div>
          <Link href="/condition-guide" className="tap mt-4 inline-flex items-center font-semibold text-forest underline">How we grade</Link>
        </section>
      )}

      {step === "damage" && (
        <section>
          <Heading focusKey={step} sub="Tap the part of the phone that's got a problem. Pick everything that applies — we don't need the story, just what works.">What&rsquo;s the &ldquo;one little thing&rdquo;?</Heading>

          <div className="mt-5 rounded-[var(--radius-card)] bg-white p-3">
            <PhoneDiagram active={region} damaged={damaged} onPick={pickRegion} />
          </div>

          <div role="tablist" aria-label="Parts of the phone" className="mt-3 flex flex-wrap gap-2">
            {REGIONS.map((r) => (
              <button key={r.id} type="button" role="tab" aria-selected={region === r.id} onClick={() => pickRegion(r.id)}
                className={`tap rounded-full border-2 px-3 text-sm font-bold ${region === r.id ? "border-forest bg-forest text-lime" : damaged.has(r.id) ? "border-sour bg-sour/10 text-sour" : "border-forest/20 bg-white text-forest"}`}>
                {r.label}{damaged.has(r.id) && <span className="sr-only"> (has a problem selected)</span>}
              </button>
            ))}
          </div>

          <div ref={panelRef} role="tabpanel" aria-label={regionMeta.label} className="mt-4 scroll-mt-4">
            <p className="text-sm font-bold uppercase tracking-wide text-stone">{regionMeta.label} · {regionMeta.hint}</p>
            <div className="mt-2 grid gap-2">
              {REGION_DEFECTS[region].map((code) => {
                const on = defects.includes(code);
                const meta = UI_DEFECTS[code];
                const follow = FOLLOW_UPS[code];
                return (
                  <div key={code} className={`rounded-2xl border-2 ${on ? "border-forest bg-lime/50" : "border-forest/15 bg-white"}`}>
                    <label className="tap flex cursor-pointer items-center gap-3 px-4 py-3">
                      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#173B30]" checked={on} onChange={() => toggleDefect(code)} />
                      <DefectGlyph code={code} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{meta.label}</span>
                        {meta.sub && <span className="block text-sm text-ink/70">{meta.sub}</span>}
                      </span>
                    </label>
                    {on && follow && (
                      <div className="border-t border-forest/10 px-4 pb-4">
                        {follow.map((q) => <Choice key={q.key} label={q.label} value={a.f?.[q.key]} choices={q.choices} onChange={(v) => setF(q.key, v)} />)}
                        {code === "FRONT_GLASS_CRACKED" && <p className="mt-3 text-sm text-ink/70">Not sure is fine — we&rsquo;ll check at inspection and raise the offer if the display is healthy.</p>}
                        {code === "CELLULAR_FAILURE" && a.f?.["cell.blocked"] === "YES" && <p className="mt-3 rounded-xl bg-lemon p-3 text-sm">Thanks for telling us. We can&rsquo;t buy a phone with a blocked IMEI, but your quote will say so plainly.</p>}
                      </div>
                    )}
                    {on && code === "DISPLAY_PROBLEM" && (
                      <fieldset className="border-t border-forest/10 px-4 pb-4">
                        <legend className="pt-3 font-semibold">What does the screen do? Pick all that apply.</legend>
                        <div className="mt-2 grid gap-2">
                          {SCREEN_ISSUES.map(([key, label]) => {
                            const chosen = (a.f?.[SCREEN_ISSUES_KEY] ?? "").split(",").filter(Boolean);
                            const sel = chosen.includes(key);
                            return (
                              <button key={key} type="button" aria-pressed={sel}
                                onClick={() => setF(SCREEN_ISSUES_KEY, (sel ? chosen.filter((c) => c !== key) : [...chosen, key]).join(","))}
                                className={`tap rounded-xl border-2 px-3 text-left text-sm font-semibold ${sel ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>{label}</button>
                            );
                          })}
                        </div>
                      </fieldset>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {defects.length > 0 && (
            <div className="mt-6 rounded-2xl bg-mist p-4">
              <p className="text-sm font-bold text-forest">So far you&rsquo;ve told us about</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {defects.filter((d) => d in UI_DEFECTS).map((d) => (
                  <li key={d}>
                    <button type="button" onClick={() => toggleDefect(d)} aria-label={`Remove ${UI_DEFECTS[d as UiDefect].label}`}
                      className="tap inline-flex items-center gap-1 rounded-full bg-white px-3 text-sm font-semibold text-forest">
                      {UI_DEFECTS[d as UiDefect].label} <span aria-hidden>×</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-stone">Apart from that, the rest of the phone looks…</legend>
            <div className="grid grid-cols-2 gap-2">
              {CONDITIONS.map(([v, t]) => <Option key={v} title={t} selected={(a.restCondition ?? "GREAT") === v} onClick={() => set({ restCondition: v })} />)}
            </div>
          </fieldset>
          <p className="mt-4 text-sm text-ink/70"><Link href="/how-we-price-damage" className="font-semibold text-forest underline">How we price damage</Link> — a cracked screen is a repair, not a death sentence.</p>
        </section>
      )}

      {step === "review" && (
        <section>
          <Heading focusKey={step} sub="Tap back to change anything. Your answers are saved.">Ready for your offer?</Heading>
          <dl className="mt-6 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
            {[
              [tablet ? "Tablet" : "Phone", model ? `${model.name} · ${a.storageGb ? gbLabel(a.storageGb) : ""} · ${a.color ?? ""}` : "—"],
              ["Carrier", model?.connectivity === "WIFI" ? "Wi-Fi only" : CARRIERS.find(([v]) => v === a.originalCarrier)?.[1] ?? "—"],
              ["Battery", BATTERY.find(([v]) => v === a.battery)?.[1] ?? "—"],
              ["Condition", a.condition === "EXCEPT"
                ? `${CONDITIONS.find(([v]) => v === (a.restCondition ?? "GREAT"))?.[1]}, except: ${defects.filter((d) => d in UI_DEFECTS).map((d) => UI_DEFECTS[d as UiDefect].label.toLowerCase()).join(", ")}`
                : CONDITIONS.find(([v]) => v === a.condition)?.[1] ?? "—"],
              ["ZIP", a.zip ?? "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 p-4"><dt className="text-stone">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-stone">
            By tapping &ldquo;Show my offer&rdquo; you agree to our <Link href="/terms" className="font-semibold text-forest underline">Terms</Link>, including no automated collection of our prices.
          </p>
        </section>
      )}

      {error && <p role="alert" className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">{error}</p>}

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-forest/10 bg-cream/95 px-4 pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          <button type="button" onClick={back} disabled={idx === 0} className="tap rounded-full border-2 border-forest px-5 font-bold text-forest disabled:opacity-30">Back</button>
          {step === "zip" && <button type="button" onClick={checkZip} disabled={busy} className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-60">{busy ? "Checking…" : "Continue"}</button>}
          {step === "damage" && (
            <button type="button" disabled={!!damageProblem} title={damageProblem ?? undefined}
              onClick={() => nextStep({ restCondition: a.restCondition ?? "GREAT" })}
              className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-40">Continue</button>
          )}
          {step === "review" && <button type="button" onClick={submit} disabled={busy} className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-60">{busy ? "Crunching numbers…" : "Show my offer"}</button>}
        </div>
        {step === "damage" && damageProblem && defects.length > 0 && <p className="mx-auto mt-1 max-w-xl text-center text-xs text-stone">{damageProblem}</p>}
      </div>
    </div>
  );
}
