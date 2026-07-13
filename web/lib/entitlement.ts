import { supabaseAuth } from './supabaseAuth'

// Server-side Pro check: the DB function is the single source of truth (active/trialing sub
// within period, or admin). Returns false for signed-out visitors — never throws into a page.
export async function isPro(): Promise<boolean> {
  try {
    const supabase = await supabaseAuth()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return false
    const { data } = await supabase.rpc('is_pro')
    return data === true
  } catch {
    return false
  }
}
