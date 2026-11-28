import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PitchOdds - football predictions, rated and scored',
    short_name: 'PitchOdds',
    description:
      'Every match rated by a statistical model and checked against bookmaker prices. Strongest picks first, every result scored in public.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F3F2EE',
    theme_color: '#F3F2EE',
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/brand/icon-192.png', type: 'image/png', sizes: '192x192', purpose: 'any' },
      { src: '/brand/icon-512.png', type: 'image/png', sizes: '512x512', purpose: 'maskable' },
    ],
  }
}
