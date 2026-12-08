import { createClient } from '@supabase/supabase-js'

// Read-only client using the public anon key under RLS. Safe in Server Components.
// The web app never writes and never calls upstream data providers or the model.
export function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY')
  return createClient(url, key, { auth: { persistSession: false } })
}

// The same read-only client, with every read kept in Next's server-side fetch cache for
// `seconds`. For reference tables that change a few times a season (teams, competitions).
// React's cache() only shares a read within one page render, so without this every page
// render and every page of every build downloaded the whole table again: 3,680 downloads of
// `teams` in one day (measured 2026-12-08), the site's largest use of the Supabase egress
// quota. Keep `seconds` at or above the pages' own `revalidate`: a lower value on a fetch
// shortens the revalidation of every page that makes it.
export function supabaseCached(seconds: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY')
  return createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, next: { revalidate: seconds } }),
    },
  })
}
