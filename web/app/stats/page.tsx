import { redirect } from 'next/navigation'

// Usage stats moved into the role-gated admin dashboard (owner decision, 2026-07-13).
export default function StatsPage() {
  redirect('/admin')
}
