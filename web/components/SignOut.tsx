'use client'

import { supabaseBrowser } from '@/lib/supabaseBrowser'
import Button from './ui/Button'

export default function SignOut() {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-11!"
      onClick={async () => {
        await supabaseBrowser().auth.signOut()
        location.href = '/login'
      }}
    >
      Sign out
    </Button>
  )
}
