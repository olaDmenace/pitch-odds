import type { Metadata } from 'next'
import Button from '@/components/ui/Button'
import Label from '@/components/ui/Label'

export const metadata: Metadata = {
  title: 'Not found',
  description: 'That page doesn’t exist.',
}

export default function NotFound() {
  return (
    <div className="wrap pb-16 pt-12 lg:pt-20">
      <div className="t-display-xl text-faint" aria-hidden="true">
        404
      </div>
      <Label className="mt-6">Error 404</Label>
      <h1 className="t-display-md anim-lines mt-2">
        <span>
          <span>No fixture here</span>
        </span>
      </h1>
      <p className="t-body-lg mt-3 max-w-[52ch] text-mut">
        The link may be broken, or it points to a match or competition that is no longer in our
        data.
      </p>
      <div className="mt-6">
        <Button href="/" arrow>
          Back to fixtures
        </Button>
      </div>
    </div>
  )
}
