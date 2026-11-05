import { getViewer } from "@/lib/auth";
import { db } from "@/lib/db";
import { json } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Tiny "who am I" for the header. Never returns anything about anyone else. */
export async function GET() {
  const v = await getViewer();
  if (!v.userId) return json({ signedIn: false });
  const admin = v.isAdmin && v.aal2 && v.adminMode;
  if (!admin) return json({ signedIn: true, isAdmin: v.isAdmin, adminMode: false, alerts: 0 });
  const [row] = await db()<{ n: number; rt: string | null }[]>`
    select (select count(*)::int from app.admin_notifications where acknowledged_at is null) n,
           (select value #>> '{}' from app.settings where key = 'realtime_admin_topic') rt`;
  // rt: the admin doorbell channel. Only verified admins in admin mode ever see its name.
  return json({ signedIn: true, isAdmin: true, adminMode: true, alerts: row.n, rt: row.rt });
}
