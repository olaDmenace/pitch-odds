// X/Twitter uses its own meta tag; serve the same branded card as Open Graph.
// Config fields must be declared literally (Next parses them statically - no re-exports).
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const runtime = 'nodejs'
export const alt = 'PitchOdds - football predictions, rated and scored'

export { default } from './opengraph-image'
