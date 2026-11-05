"use client";
import { useState } from "react";
import { PHOTO_KINDS, type PhotoKind } from "@/lib/photo-kinds";

type SlotState = { status: "idle" | "uploading" | "done" | "error"; preview?: string; error?: string };

/**
 * Shrinks a phone photo in the browser before upload: a 4–8 MB camera shot becomes ~300 KB, which
 * matters on a weak cell signal. Drawing onto a canvas also drops the EXIF metadata (GPS and all),
 * and createImageBitmap decodes HEIC on iPhones, so what we send is a plain JPEG.
 * If anything here fails we just send the original file and let the server do the same work.
 */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

export function PhotoUpload({ token, scope, existing = [], title = "Add photos (optional)" }: { token: string; scope: "quote" | "track"; existing?: string[]; title?: string }) {
  const [slots, setSlots] = useState<Record<string, SlotState>>(() =>
    Object.fromEntries(existing.map((k) => [k, { status: "done" } satisfies SlotState]))
  );
  const done = Object.values(slots).filter((s) => s.status === "done").length;

  async function upload(kind: PhotoKind, file: File | undefined) {
    if (!file) return;
    const preview = URL.createObjectURL(file);
    setSlots((s) => ({ ...s, [kind]: { status: "uploading", preview } }));
    try {
      const body = new FormData();
      body.set("token", token);
      body.set("scope", scope);
      body.set("kind", kind);
      body.set("file", await shrink(file), "photo.jpg");
      const r = await fetch("/api/photos", { method: "POST", body });
      const d = await r.json().catch(() => ({}));
      setSlots((s) => ({ ...s, [kind]: r.ok ? { status: "done", preview } : { status: "error", preview, error: d.error ?? "Upload failed — try again." } }));
    } catch {
      setSlots((s) => ({ ...s, [kind]: { status: "error", preview, error: "Network hiccup — try again." } }));
    }
  }

  return (
    <section aria-labelledby="photos-h" className="rounded-[var(--radius-card)] border border-forest/10 bg-white p-5">
      <h2 id="photos-h" className="text-xl font-extrabold text-forest">{title}</h2>
      <p className="mt-1 text-sm text-ink/75">
        Honest photos prevent unpleasant surprises at inspection — show us the scratches too. Location data is stripped before anything is saved, and only we can see them.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {PHOTO_KINDS.map(([kind, label, hint]) => {
          const s = slots[kind] ?? { status: "idle" };
          return (
            <li key={kind}>
              <label className={`tap flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 ${s.status === "done" ? "border-forest bg-lime/40" : s.status === "error" ? "border-sour" : "border-dashed border-forest/30"}`}>
                <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-mist">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.preview ? <img src={s.preview} alt="" className="h-full w-full object-cover" /> : <span aria-hidden className="text-2xl text-forest/50">+</span>}
                  {s.status === "uploading" && <span className="absolute inset-0 animate-pulse bg-white/60" aria-hidden />}
                </span>
                <span className="min-w-0">
                  <span className="block font-bold">{label}{s.status === "done" && <span className="text-forest"> ✓</span>}</span>
                  <span className="block text-xs text-ink/70">{s.status === "uploading" ? "Uploading…" : s.status === "error" ? s.error : hint}</span>
                </span>
                <input type="file" accept="image/*" className="sr-only" aria-label={`${label} photo`} onChange={(e) => upload(kind, e.target.files?.[0])} />
              </label>
            </li>
          );
        })}
      </ul>
      {done > 0 && <p className="mt-3 text-sm font-semibold text-forest">{done} photo{done === 1 ? "" : "s"} saved. You can retake any of them.</p>}
    </section>
  );
}
