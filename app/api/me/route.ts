import { getViewer } from "@/lib/auth";
import { db } from "@/lib/db";
import { json } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Tiny "who am I" for the header. Never returns anything about anyone else. */
export async function GET() {
  const v = await getViewer();
  if (!v.userId) return json({ signedIn: false });
  let alerts = 0;
  const admin = v.isAdmin && v.aal2 && v.adminMode;
  if (admin) {
    const [row] = await db()<{ n: number }[]>`select count(*)::int n from app.admin_notifications where acknowledged_at is null`;
    alerts = row.n;
  }
  return json({ signedIn: true, isAdmin: v.isAdmin, adminMode: admin, alerts });
}
