import type { Metadata } from 'next'
import { pageMeta } from '@/lib/seo'

// The sign-in form is a client component and cannot export metadata itself. Nothing here is
// worth a search result, so it stays out of the index.
export const metadata: Metadata = {
  ...pageMeta({
    title: 'Sign in',
    description: 'Sign in to PitchOdds with a one-time code sent to your email.',
    path: '/login',
    index: false,
  }),
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children
}
