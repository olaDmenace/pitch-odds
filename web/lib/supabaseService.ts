import { createClient } from '@supabase/supabase-js'

// SERVER-ONLY service-role client for billing writes (webhook, checkout, promo redemption).
// RLS is bypassed by design here — these routes are the trusted writers for subscriptions.
// NEVER import from a client component; the key must exist only in server env (no NEXT_PUBLIC).
export function supabaseService() {
  if (typeof window !== 'undefined') throw new Error('supabaseService is server-only')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY (server env)')
  return createClient(url, key, { auth: { persistSession: false } })
}
