import { createClient } from '@supabase/supabase-js'

// Read-only client using the public anon key under RLS. Safe in Server Components.
// The web app never writes and never touches football-data.org or the model.
export function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY')
  return createClient(url, key, { auth: { persistSession: false } })
}
