import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "./db";
import { supabaseServer } from "./supabase/server";
import { authConfigured } from "./supabase/env";

export const ADMIN_MODE_COOKIE = "sb_admin_mode";

export interface Viewer {
  userId: string | null;
  email: string | null;
  /** uid is on the explicit allow-list in app.admin_users (never inferred from the email) */
  isAdmin: boolean;
  /** this session passed a TOTP challenge */
  aal2: boolean;
  /** admin flipped the admin-mode toggle on */
  adminMode: boolean;
}

const ANON: Viewer = { userId: null, email: null, isAdmin: false, aal2: false, adminMode: false };

/** Who is looking at this request. Cached per request, so call it freely. */
export const getViewer = cache(async (): Promise<Viewer> => {
  if (!authConfigured()) return ANON;
  const store = await cookies();
  // Anonymous visitors skip the round-trip to Supabase entirely.
  if (!store.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"))) return ANON;
  const supabase = await supabaseServer();
  // getUser() validates the token with Supabase; getSession() alone would trust the cookie.
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return ANON;
  const [row] = await db()<{ uid: string }[]>`select uid from app.admin_users where uid = ${user.id}`;
  const isAdmin = !!row;
  let aal2 = false;
  if (isAdmin) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    aal2 = aal?.currentLevel === "aal2";
  }
  return {
    userId: user.id,
    email: user.email ?? null,
    isAdmin,
    aal2,
    adminMode: isAdmin && store.get(ADMIN_MODE_COOKIE)?.value === "1",
  };
});

export type AdminViewer = Viewer & { userId: string; isAdmin: true };

/** Admin pages: non-admins get a plain 404 so the admin area doesn't advertise itself. */
export async function requireAdminPage(): Promise<AdminViewer> {
  const v = await getViewer();
  if (!v.userId || !v.isAdmin) notFound();
  if (!v.aal2) redirect("/account/mfa");
  if (!v.adminMode) redirect("/account?admin=off");
  return v as AdminViewer;
}

/** Server actions and admin API routes. Layout checks don't protect actions, so every action calls this. */
export async function requireAdmin(): Promise<AdminViewer> {
  const v = await getViewer();
  if (!v.userId || !v.isAdmin || !v.aal2 || !v.adminMode) throw new Error("Not authorized");
  return v as AdminViewer;
}

export const actorOf = (v: { userId: string }) => `admin:${v.userId}`;

type Sql = ReturnType<typeof db>;
export async function audit(
  sql: Sql,
  actor: string,
  action: string,
  entity: string,
  entityId: string | null,
  before: unknown = null,
  after: unknown = null
) {
  await sql`insert into app.audit_log (actor, action, entity, entity_id, before, after)
    values (${actor}, ${action}, ${entity}, ${entityId}, ${before === null ? null : sql.json(before as never)}, ${after === null ? null : sql.json(after as never)})`;
}
