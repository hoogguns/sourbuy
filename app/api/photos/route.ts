import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { isSameOrigin, json, rateLimit, sha256 } from "@/lib/security";
import { MAX_PHOTOS_PER_QUOTE, MAX_UPLOAD_BYTES, normalizeImage, photosEnabled, sniffImage, storePhoto } from "@/lib/photos";
import { isPhotoKind } from "@/lib/photo-kinds";

export const dynamic = "force-dynamic";

/**
 * Guided photo upload, authorised by the secret quote or tracking link (no account needed).
 * Every image is sniffed by its bytes, re-encoded to a metadata-free JPEG, and stored in a private bucket
 * that only the server's secret key can read. Photos expire with the 90-day retention on app.photos.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Bad origin" }, 403);
  if (!photosEnabled()) return json({ error: "Photo uploads aren't switched on yet." }, 503);
  if (!(await rateLimit("photo", req, 40, 3600))) return json({ error: "That's a lot of photos. Try again in a bit." }, 429);

  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  const scope = String(form?.get("scope") ?? "");
  const kind = String(form?.get("kind") ?? "");
  const file = form?.get("file");
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token) || !["quote", "track"].includes(scope) || !isPhotoKind(kind) || !(file instanceof File))
    return json({ error: "Bad request" }, 400);
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) return json({ error: "Photos need to be under 8 MB." }, 413);

  const sql = db();
  const [q] = scope === "quote"
    ? await sql<{ id: string }[]>`select id from app.quotes where access_token_hash = ${sha256(token)}`
    : await sql<{ id: string }[]>`select quote_id id from app.transactions where access_token_hash = ${sha256(token)}`;
  if (!q) return json({ error: "We couldn't find that quote." }, 404);
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int n from app.photos where quote_id = ${q.id} and kind <> 'CHALLENGE_EVIDENCE'`;
  if (n >= MAX_PHOTOS_PER_QUOTE) return json({ error: `That's the limit of ${MAX_PHOTOS_PER_QUOTE} photos for one phone. Thanks for being thorough!` }, 409);

  const raw = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(raw);
  if (!type) return json({ error: "That file isn't a photo we can read. JPEG, PNG or WebP work." }, 415);
  let img: { data: Buffer; width: number; height: number };
  try {
    img = await normalizeImage(raw);
  } catch {
    return json({ error: type === "heic" ? "We couldn't read that HEIC photo. Try again from the camera, or set Camera → Formats → Most Compatible." : "We couldn't read that photo." }, 415);
  }

  const id = randomUUID();
  const path = `${q.id}/${id}.jpg`;
  await storePhoto(path, img.data);
  await sql`insert into app.photos (id, quote_id, kind, storage_path, mime, bytes, width, height)
    values (${id}, ${q.id}, ${kind}, ${path}, 'image/jpeg', ${img.data.length}, ${img.width}, ${img.height})`;
  return json({ id, kind });
}
