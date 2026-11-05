import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { readPhoto } from "@/lib/photos";

export const dynamic = "force-dynamic";

/** Streams a customer photo to the admin. There are no public or signed URLs: every view goes through this check. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [p] = await db()<{ storage_path: string }[]>`select storage_path from app.photos where id = ${id}`;
  const data = p ? await readPhoto(p.storage_path) : null;
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" },
  });
}
