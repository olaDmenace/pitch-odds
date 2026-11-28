import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// iOS home-screen icon: the app mark (ink P over a tick bar, on signal orange). Apple icons
// must be raster, so this serves the pre-rendered 192px brand PNG that
// web/scripts/make_brand_icons.py generates - one drawing for web, iOS and Android.
export const size = { width: 192, height: 192 }
export const contentType = 'image/png'

export default async function AppleIcon() {
  const png = await readFile(join(process.cwd(), 'public/brand/icon-192.png'))
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': contentType } })
}
