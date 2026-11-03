import { db } from "@/lib/db";
import { json } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db()`select 1`;
    return json({ ok: true, db: "up" });
  } catch {
    return json({ ok: false, db: "down" }, 503);
  }
}
