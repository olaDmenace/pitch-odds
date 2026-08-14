import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'

// Refreshes the Supabase session cookie when needed. Scoped to the authed area only — public
// pages stay cookie-free and fully cacheable.
export async function middleware(request: NextRequest) {
  // Safety net: if Supabase ever falls back to the Site URL (allow-list mismatch), the auth
  // code lands on '/' — hand it to the callback so sign-in completes instead of dying quietly.
  if (request.nextUrl.pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/callback'
    return NextResponse.redirect(url)
  }
  // Referral landing: stash ?ref= in a 30-day cookie so it survives until the visitor signs up.
  const ref = request.nextUrl.searchParams.get('ref')
  if (request.nextUrl.pathname === '/' && ref && /^[a-z0-9]{4,16}$/i.test(ref)) {
    const clean = request.nextUrl.clone()
    clean.searchParams.delete('ref')
    const res = NextResponse.redirect(clean)
    res.cookies.set('po_ref', ref, { maxAge: 30 * 24 * 3600, path: '/' })
    return res
  }
  // No Supabase auth cookie -> nothing to refresh. The homepage is in the matcher (for the
  // ?code= and ?ref= handling above), so without this gate every anonymous visitor cost an
  // auth round-trip on the most-visited route — pure Fluid CPU waste.
  if (!request.cookies.getAll().some((c) => c.name.startsWith('sb-'))) {
    return NextResponse.next({ request })
  }
  let response = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    }
  )
  await supabase.auth.getUser()
  return response
}

export const config = { matcher: ['/', '/admin/:path*', '/account', '/login', '/auth/:path*'] }
