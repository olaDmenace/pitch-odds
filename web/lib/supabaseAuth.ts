import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

// Cookie-based Supabase client for Server Components / route handlers — carries the signed-in
// user's session, so RLS runs as that user (unlike lib/supabase.ts, which is the anonymous
// read-only client for public data).
export async function supabaseAuth() {
  const cookieStore = await cookies()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            /* Server Component render — middleware handles the refresh write */
          }
        },
      },
    }
  )
}
