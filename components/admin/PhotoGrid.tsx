import { setPhotoReview } from "@/app/admin/_actions/ops";

const KIND: Record<string, string> = {
  FRONT_ON: "Front, screen on", FRONT_OFF: "Front, screen off", BACK: "Back", SIDE: "Sides", DEFECT_CLOSEUP: "Damage close-up",
  DETAILS: "About screen", CHALLENGE_EVIDENCE: "Challenge evidence", INSPECTION: "Inspection",
};

export interface AdminPhoto { id: string; kind: string; review_status: string; created_at: Date; width: number | null; height: number | null }

/** Photos load through /api/admin/photo/[id], which re-checks admin access on every image. */
export function PhotoGrid({ photos, returnTo }: { photos: AdminPhoto[]; returnTo: string }) {
  if (!photos.length) return <p className="text-sm text-stone">No photos yet.</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map((p) => (
        <li key={p.id} className={`overflow-hidden rounded-2xl border-2 ${p.review_status === "FLAGGED" ? "border-sour" : p.review_status === "OK" ? "border-forest/30" : "border-lemon"}`}>
          <a href={`/api/admin/photo/${p.id}`} target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/admin/photo/${p.id}`} alt={KIND[p.kind] ?? p.kind} loading="lazy" className="aspect-square w-full bg-mist object-cover" />
          </a>
          <div className="p-2">
            <p className="text-xs font-bold">{KIND[p.kind] ?? p.kind}</p>
            <p className="text-[11px] text-stone">{p.created_at.toLocaleString("en-US", { timeZone: "America/Denver" })}</p>
            <div className="mt-1 flex gap-1">
              {(["OK", "FLAGGED"] as const).map((verdict) => (
                <form key={verdict} action={setPhotoReview}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="verdict" value={p.review_status === verdict ? "NEW" : verdict} />
                  <input type="hidden" name="return" value={returnTo} />
                  <button className={`tap rounded-full px-2 text-xs font-bold ${p.review_status === verdict ? (verdict === "OK" ? "bg-lime text-forest" : "bg-sour text-white") : "border border-forest/30 text-forest"}`}>
                    {verdict === "OK" ? "Looks right" : "Flag"}
                  </button>
                </form>
              ))}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
