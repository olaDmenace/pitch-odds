import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PitchOdds — calibrated football predictions',
    short_name: 'PitchOdds',
    description:
      'Calibrated pre-match football probabilities with shown reasoning and an honest, public track record.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0f0f0e',
    theme_color: '#0f0f0e',
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/apple-icon', type: 'image/png', sizes: '180x180' },
    ],
  }
}
