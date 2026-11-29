import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo'

// Private and machine-only paths. /login, /account and shared /mix/<ids> links are NOT listed:
// they carry a noindex tag instead, which a crawler can only obey if it is allowed to fetch
// the page - and blocking /mix/ here would also stop X, WhatsApp and Telegram from fetching
// the share card. /api/v1 is the public read API and stays open.
const PRIVATE = ['/api/', '/admin', '/auth/', '/stats']
const OPEN = ['/', '/api/v1/']

// Search and answer engines we explicitly welcome. They are already covered by `*`; naming
// them records the decision, so tightening `*` later cannot silently drop the site from AI
// search. Everything public here is meant to be read, quoted and cited.
const AI_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: OPEN, disallow: PRIVATE },
      { userAgent: AI_AGENTS, allow: OPEN, disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
