import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Share-card images are rendered outside the page, so they cannot read CSS variables or the
// next/font files: the brand colours are repeated here (the one sanctioned place for literals
// outside globals.css) and the fonts are loaded from disk.
export const OG = {
  page: '#F3F2EE',
  bg: '#E9E7E2',
  sunken: '#DEDCD6',
  ink: '#0E0E0E',
  mut: '#5F5E59',
  faint: '#9A9993',
  signal: '#FF4B1F',
  hero: '#FDCD04',
} as const

export async function ogFonts() {
  const dir = join(process.cwd(), 'assets/fonts')
  const [teko, archivo] = await Promise.all([
    readFile(join(dir, 'Teko_700Bold.ttf')),
    readFile(join(dir, 'Archivo_500Medium.ttf')),
  ])
  return [
    { name: 'Teko', data: teko, weight: 700 as const, style: 'normal' as const },
    { name: 'Archivo', data: archivo, weight: 500 as const, style: 'normal' as const },
  ]
}
