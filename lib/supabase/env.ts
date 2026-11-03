/** Public by design: the publishable key only allows what Auth + RLS allow, and every app table denies it. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const authConfigured = () => !!SUPABASE_URL && !!SUPABASE_KEY;
