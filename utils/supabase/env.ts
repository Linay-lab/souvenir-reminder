// Supabase public configuration.
// Vercel Preview may define either NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (new name)
// or NEXT_PUBLIC_SUPABASE_ANON_KEY (legacy name). Both are public client keys;
// never put a service_role key in a NEXT_PUBLIC_ variable.
// Each variable is referenced literally so Next.js can inline it at build time.

export function getSupabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase 設定缺少 NEXT_PUBLIC_SUPABASE_URL，或 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY／NEXT_PUBLIC_SUPABASE_ANON_KEY。"
    );
  }
  return { url, key };
}
