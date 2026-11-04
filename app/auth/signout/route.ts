import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_MODE_COOKIE } from "@/lib/auth";
import { isSameOrigin } from "@/lib/security";
import { publicOrigin } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse("Bad origin", { status: 403 });
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  const res = NextResponse.redirect(new URL("/", publicOrigin(req)), 303);
  res.cookies.delete(ADMIN_MODE_COOKIE);
  return res;
}
