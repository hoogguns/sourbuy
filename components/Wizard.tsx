"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Model = { slug: string; name: string; generation: string; quotingEnabled: boolean; storage: number[]; colors: string[] };
type Answers = {
  zip?: string;
  eligibility?: { sameDayEligible: boolean; city?: string } | null;
  category?: string;
  manufacturer?: string;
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
  display?: string; // follow-ups for cracked front glass
  touch?: string;
  marks?: string;
  /** came in from the model search: ask for the ZIP at the end instead of first */
  zipLast?: boolean;
};

const gbLabel = (gb: number) => (gb >= 1024 ? `${gb / 1024}TB` : `${gb}GB`);

const CARRIERS: [string, string][] = [
  ["UNLOCKED", "Bought unlocked (Apple, Best Buy unlocked…)"], ["ATT", "AT&T"], ["VERIZON", "Verizon"], ["TMOBILE", "T-Mobile"],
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
const DEFECT_GROUPS: { region: string; items: [string, string][] }[] = [
  { region: "Front", items: [["FRONT_GLASS_CRACKED", "Cracked front glass"], ["FRONT_GLASS_SCRATCHES", "Scratches on the screen"], ["FACE_ID_FAILURE", "Face ID doesn't work"]] },
  { region: "Back & cameras", items: [["BACK_GLASS_CRACKED", "Cracked back glass"], ["CAMERA_LENS_CRACKED", "Cracked camera lens"], ["CAMERA_FAILURE", "Camera doesn't work right"]] },
  { region: "Sides & frame", items: [["FRAME_DENTS", "Dents or dings"], ["FRAME_BENT", "Bent frame"], ["BUTTON_FAILURE", "A button doesn't work"]] },
  { region: "Bottom", items: [["CHARGING_PORT", "Charging port issue"], ["SPEAKER_MIC", "Speaker or mic issue"]] },
  { region: "Inside", items: [["CELLULAR_FAILURE", "No cell signal"], ["WATER_EXPOSURE", "Got wet recently"], ["NO_POWER", "Won't turn on"]] },
];

type StepId = "zip" | "category" | "manufacturer" | "model" | "storage" | "color" | "carrier" | "lock" | "financing" | "battery" | "condition" | "damage" | "review";

function stepsFor(a: Answers): StepId[] {
  const s: StepId[] = a.zipLast ? [] : ["zip"];
  s.push("category", "manufacturer", "model", "storage", "color", "carrier");
  if (a.originalCarrier !== "UNLOCKED") s.push("lock");
  s.push("financing", "battery", "condition");
  if (a.condition === "EXCEPT") s.push("damage");
  if (a.zipLast) s.push("zip");
  s.push("review");
  return s;
}

/** Turn the friendly damage answers into the engine's defect codes. */
export function toDefects(a: Answers): string[] {
  const out = new Set<string>();
  for (const d of a.defects ?? []) {
    if (d !== "FRONT_GLASS_CRACKED") out.add(d);
  }
  if (a.defects?.includes("FRONT_GLASS_CRACKED")) {
    const healthy = a.display === "YES" && a.touch === "YES" && a.marks === "NO";
    out.add(healthy ? "FRONT_GLASS_CRACKED_DISPLAY_OK" : "FRONT_GLASS_CRACKED_DISPLAY_DEFECTS");
    if (a.touch === "NO") out.add("TOUCH_FAILURE");
    if (a.display === "NO") out.add("DISPLAY_DEAD");
  }
  return [...out];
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

function YesNo({ label, value, onChange }: { label: string; value?: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="mt-4">
      <legend className="font-semibold">{label}</legend>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {[["YES", "Yes"], ["NO", "No"], ["UNSURE", "Not sure"]].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`tap rounded-xl border-2 px-2 py-2 font-semibold ${value === v ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>{l}</button>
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

export function Wizard({ initialModel, initialStorage }: { initialModel?: string; initialStorage?: number }) {
  const router = useRouter();
  const [models, setModels] = useState<Model[] | null>(null);
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState<StepId>("zip");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const saveTimer = useRef<number | undefined>(undefined);
  const deepLinked = useRef(false);

  useEffect(() => {
    fetch("/api/catalog").then((r) => r.json()).then((d) => setModels(d.models)).catch(() => setError("Couldn't load the phone list. Refresh to try again."));
    fetch("/api/draft").then((r) => r.json()).then((d) => {
      if (d?.answers && Object.keys(d.answers).length) setA(d.answers);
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
    setA((prev) => ({ zip: prev.zip, category: "phone", manufacturer: "apple", modelSlug: m.slug, storageGb, zipLast: true }));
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
      fetch("/api/draft", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: a, step }) }).catch(() => {});
    }, 400);
  }, [a, step, loaded]);

  const steps = stepsFor(a);
  const idx = Math.max(0, steps.indexOf(step));
  const model = models?.find((m) => m.slug === a.modelSlug);
  const set = (patch: Partial<Answers>) => setA((prev) => ({ ...prev, ...patch }));
  const go = (next: StepId) => { setError(null); setStep(next); window.scrollTo({ top: 0 }); };
  const nextStep = (patch: Partial<Answers> = {}) => {
    const merged = { ...a, ...patch };
    setA(merged);
    const seq = stepsFor(merged);
    go(seq[Math.min(seq.indexOf(step) + 1, seq.length - 1)]);
  };
  const back = () => { if (idx > 0) go(steps[idx - 1]); };

  const grouped = useMemo(() => {
    const list = (models ?? []).filter((m) => m.name.toLowerCase().includes(filter.toLowerCase()));
    const out = new Map<string, Model[]>();
    for (const m of list) out.set(m.generation, [...(out.get(m.generation) ?? []), m]);
    return [...out.entries()];
  }, [models, filter]);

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
      const body = {
        zip: a.zip, modelSlug: a.modelSlug, storageGb: a.storageGb, color: a.color,
        originalCarrier: a.originalCarrier, lockStatus: a.originalCarrier === "UNLOCKED" ? "UNLOCKED" : a.lockStatus,
        financing: a.financing, battery: a.battery,
        condition: a.condition === "EXCEPT" ? a.restCondition ?? "GREAT" : a.condition,
        defects: a.condition === "EXCEPT" ? toDefects(a) : [],
        followUps: a.defects?.includes("FRONT_GLASS_CRACKED") ? { display: a.display ?? "UNSURE", touch: a.touch ?? "UNSURE", marks: a.marks ?? "UNSURE" } : {},
      };
      const r = await fetch("/api/quote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) return setError(d.error ?? "We couldn't build that quote.");
      router.push(`/quote/${d.token}`);
    } catch {
      setError("Network hiccup. Your answers are saved — try again.");
    } finally { setBusy(false); }
  }

  if (!loaded) return <div className="mx-auto max-w-xl px-4 py-16 text-ink/60">Loading your quote…</div>;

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
            <Option title="Phone" sub="iPhones get an instant offer" selected={a.category === "phone"} onClick={() => nextStep({ category: "phone" })} />
            {[["tablet", "Tablet"], ["watch", "Watch"], ["laptop", "Laptop"]].map(([v, l]) => (
              <Option key={v} title={l} sub="Human quote — we'll price it by hand" selected={a.category === v} onClick={() => set({ category: v })} />
            ))}
          </div>
          {a.category && a.category !== "phone" && (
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
            <Option title="Apple" sub="iPhone" selected={a.manufacturer === "apple"} onClick={() => nextStep({ manufacturer: "apple" })} />
            <Option title="Someone else" sub="Samsung, Google, and friends — human quote for now" selected={a.manufacturer === "other"} onClick={() => set({ manufacturer: "other" })} />
          </div>
          {a.manufacturer === "other" && (
            <Link href="/contact?topic=other-phone" className="tap mt-6 inline-flex items-center rounded-full bg-forest px-5 font-bold text-lime">Request a manual quote</Link>
          )}
        </section>
      )}

      {step === "model" && (
        <section>
          <Heading focusKey={step} sub="Not sure? Settings → General → About shows the model name.">Which iPhone?</Heading>
          <label htmlFor="mf" className="sr-only">Search models</label>
          <input id="mf" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search, e.g. 14 Pro"
            className="mt-6 w-full rounded-2xl border-2 border-forest/20 bg-white px-4 py-3 text-lg outline-none focus:border-forest" />
          {!models && <p className="mt-6 text-ink/60">Loading phones…</p>}
          {models && models.length === 0 && (
            <p className="mt-6 rounded-2xl bg-lemon p-5 text-ink/80">We&rsquo;re updating our prices right now. Check back shortly, or <Link href="/contact" className="font-bold underline">ask for a human quote</Link>.</p>
          )}
          <div className="mt-4 space-y-5">
            {grouped.map(([gen, list]) => (
              <div key={gen}>
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-stone">{gen === "SE" ? "iPhone SE" : `iPhone ${gen} family`}</h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((m) => (
                    <Option key={m.slug} title={m.name} selected={a.modelSlug === m.slug}
                      onClick={() => nextStep({ modelSlug: m.slug, storageGb: undefined, color: undefined })} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-ink/70">Don&rsquo;t see yours? <Link href="/contact?topic=other-iphone" className="font-bold text-forest underline">Get a human quote</Link> — we&rsquo;d rather price it by hand than guess.</p>
        </section>
      )}

      {step === "storage" && model && (
        <section>
          <Heading focusKey={step} sub="Settings → General → About → Capacity">How much storage?</Heading>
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
            {CARRIERS.map(([v, l]) => <Option key={v} title={l} selected={a.originalCarrier === v} onClick={() => nextStep({ originalCarrier: v })} />)}
          </div>
        </section>
      )}

      {step === "lock" && (
        <section>
          <Heading focusKey={step} sub="Settings → General → About → Carrier Lock says ‘No SIM restrictions’ when it's unlocked.">Is it unlocked now?</Heading>
          <div className="mt-6 grid gap-3">
            <Option title="Yes, unlocked" sub="No SIM restrictions" selected={a.lockStatus === "UNLOCKED"} onClick={() => nextStep({ lockStatus: "UNLOCKED" })} />
            <Option title="Still locked to the carrier" selected={a.lockStatus === "LOCKED"} onClick={() => nextStep({ lockStatus: "LOCKED" })} />
            <Option title="I'm not sure" sub="We'll check at inspection" selected={a.lockStatus === "UNKNOWN"} onClick={() => nextStep({ lockStatus: "UNKNOWN" })} />
          </div>
        </section>
      )}

      {step === "financing" && (
        <section>
          <Heading focusKey={step} sub="We can still quote it — this only affects when we can complete the purchase.">Is the phone paid off?</Heading>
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
          <Heading focusKey={step} sub="Settings → Battery → Battery Health. Your battery's tired? We get it.">What&rsquo;s the battery health?</Heading>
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
              <span className="block text-lg font-extrabold text-forest">My phone is in great shape… except for one little thing.</span>
              <span className="mt-1 block text-sm text-ink/75">Cracked glass, a bad port, a dinged corner — tell us exactly what&rsquo;s up.</span>
            </button>
            {CONDITIONS.map(([v, t, s]) => <Option key={v} title={t} sub={s} selected={a.condition === v} onClick={() => nextStep({ condition: v, defects: [] })} />)}
          </div>
          <Link href="/condition-guide" className="tap mt-4 inline-flex items-center font-semibold text-forest underline">How we grade</Link>
        </section>
      )}

      {step === "damage" && (
        <section>
          <Heading focusKey={step} sub="Pick everything that applies. We don't need the story — just what works.">What&rsquo;s the &ldquo;one little thing&rdquo;?</Heading>
          <div className="mt-6 space-y-6">
            {DEFECT_GROUPS.map((g) => (
              <fieldset key={g.region}>
                <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-stone">{g.region}</legend>
                <div className="grid gap-2">
                  {g.items.map(([code, label]) => {
                    const on = a.defects?.includes(code) ?? false;
                    return (
                      <label key={code} className={`tap flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 ${on ? "border-forest bg-lime" : "border-forest/15 bg-white"}`}>
                        <input type="checkbox" className="h-5 w-5 accent-[#173B30]" checked={on}
                          onChange={() => set({ defects: on ? (a.defects ?? []).filter((d) => d !== code) : [...(a.defects ?? []), code] })} />
                        <span className="font-semibold">{label}</span>
                      </label>
                    );
                  })}
                </div>
                {g.region === "Front" && a.defects?.includes("FRONT_GLASS_CRACKED") && (
                  <div className="mt-3 rounded-2xl bg-mist p-4">
                    <p className="font-bold text-forest">A few quick questions about that crack</p>
                    <YesNo label="Does the display show a normal, clear image?" value={a.display} onChange={(v) => set({ display: v })} />
                    <YesNo label="Does touch work everywhere on the screen?" value={a.touch} onChange={(v) => set({ touch: v })} />
                    <YesNo label="Any colored lines, black spots, or odd colors?" value={a.marks} onChange={(v) => set({ marks: v })} />
                    <p className="mt-3 text-sm text-ink/70">Not sure is fine — we&rsquo;ll check at inspection and raise the offer if the display is healthy.</p>
                  </div>
                )}
              </fieldset>
            ))}
            <fieldset>
              <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-stone">Apart from that, the rest of the phone looks…</legend>
              <div className="grid grid-cols-2 gap-2">
                {CONDITIONS.map(([v, t]) => <Option key={v} title={t} selected={(a.restCondition ?? "GREAT") === v} onClick={() => set({ restCondition: v })} />)}
              </div>
            </fieldset>
          </div>
        </section>
      )}

      {step === "review" && (
        <section>
          <Heading focusKey={step} sub="Tap back to change anything. Your answers are saved.">Ready for your offer?</Heading>
          <dl className="mt-6 divide-y divide-forest/10 rounded-2xl border border-forest/10 bg-white">
            {[
              ["Phone", model ? `${model.name} · ${a.storageGb ? gbLabel(a.storageGb) : ""} · ${a.color ?? ""}` : "—"],
              ["Carrier", CARRIERS.find(([v]) => v === a.originalCarrier)?.[1] ?? "—"],
              ["Battery", BATTERY.find(([v]) => v === a.battery)?.[1] ?? "—"],
              ["Condition", a.condition === "EXCEPT" ? `Great, except: ${(a.defects ?? []).length} issue(s)` : CONDITIONS.find(([v]) => v === a.condition)?.[1] ?? "—"],
              ["ZIP", a.zip ?? "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 p-4"><dt className="text-stone">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
            ))}
          </dl>
        </section>
      )}

      {error && <p role="alert" className="mt-4 rounded-xl bg-sour/10 p-3 font-semibold text-sour">{error}</p>}

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-forest/10 bg-cream/95 px-4 pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-3">
          <button type="button" onClick={back} disabled={idx === 0} className="tap rounded-full border-2 border-forest px-5 font-bold text-forest disabled:opacity-30">Back</button>
          {step === "zip" && <button type="button" onClick={checkZip} disabled={busy} className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-60">{busy ? "Checking…" : "Continue"}</button>}
          {step === "damage" && (
            <button type="button" disabled={!(a.defects ?? []).length} onClick={() => nextStep({ restCondition: a.restCondition ?? "GREAT" })} className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-40">Continue</button>
          )}
          {step === "review" && <button type="button" onClick={submit} disabled={busy} className="tap flex-1 rounded-full bg-forest font-extrabold text-lime disabled:opacity-60">{busy ? "Crunching numbers…" : "Show my offer"}</button>}
        </div>
      </div>
    </div>
  );
}
