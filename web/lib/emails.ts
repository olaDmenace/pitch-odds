// Transactional email templates + sender. Provider-agnostic by design: any SMTP relay
// (Mailrelay today) via SMTP_* env vars - switching providers is an env change, never a code
// change. Dormant until SMTP_HOST exists, so every trigger point is wired and lights up on
// configuration. One shared shell keeps everything on-brand; every template ends honestly.
import nodemailer from 'nodemailer'

const FROM = process.env.EMAIL_FROM ?? 'PitchOdds <hello@pitchodds.app>'
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'

// Email clients read neither CSS variables nor web fonts reliably, so the site's "Matchday"
// theme (app/globals.css) is written out here: page #F3F2EE, block #E9E7E2, ink #0E0E0E,
// signal #FF4B1F, hit #15803D, and Teko with a condensed fallback for display type. The hero
// yellow is kept for the one headline number in the weekly digest and is not used here.
// The same frame lives in model/src/pitchodds/digest.py (weekly digest) and
// supabase/templates/*.html (sign-in emails). Change one, change the others.
const PAGE = '#F3F2EE'
const BLOCK = '#E9E7E2'
const INK = '#0E0E0E'
const MUT = '#5F5E59'
const SIGNAL = '#FF4B1F'
const SIGNAL_INK = '#C9340E'
const DISPLAY = "Teko,'Oswald','Roboto Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif"
const SANS = "Archivo,'Helvetica Neue',Helvetica,Arial,sans-serif"

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// `label` is the small line above the title (what kind of email this is). Forced light, so a
// dark-mode client does not invert the ink and the page into something unreadable.
function shell(title: string, bodyHtml: string, label = 'Your account'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};color:${INK};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="background:${PAGE}">
<tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">
<tr><td style="padding:0 4px 18px;font-family:${DISPLAY};font-size:32px;font-weight:700;line-height:1;letter-spacing:.02em;text-transform:uppercase;color:${INK}">
<a href="${SITE}" style="color:${INK};text-decoration:none">Pitch<span style="color:${SIGNAL}">Odds</span></a>
</td></tr>
<tr><td style="padding:0 4px 16px">
<div style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${MUT};padding-bottom:8px">${esc(label)}</div>
<h1 style="margin:0;font-family:${DISPLAY};font-size:44px;font-weight:700;line-height:.92;text-transform:uppercase;color:${INK}">${esc(title)}</h1>
</td></tr>
<tr><td bgcolor="${BLOCK}" style="background:${BLOCK};border-radius:16px;padding:22px 20px;font-family:${SANS};font-size:14.5px;line-height:1.6;color:${INK}">${bodyHtml}</td></tr>
<tr><td style="padding:18px 4px 0;font-family:${SANS};font-size:11.5px;line-height:1.55;color:${MUT}">
Statistics and information - not betting advice. 18+.<br>
Every result is scored in public, wins and losses alike.
<a href="${SITE}/results" style="color:${SIGNAL_INK}">The record</a> &middot;
<a href="${SITE}/account" style="color:${MUT}">Manage account</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

const btn = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:14px;background:${INK};color:${PAGE};font-family:${DISPLAY};font-size:19px;font-weight:600;line-height:1;letter-spacing:.04em;text-transform:uppercase;padding:15px 18px 12px;border-radius:10px;text-decoration:none">${label} &rarr;</a>`

// A plain-text part for clients that show no HTML: links keep their address, lists keep
// their bullets, everything else loses its tags.
export function toText(html: string): string {
  const body = html.replace(/^[\s\S]*?<body[^>]*>/i, '')
  return body
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, text: string) => {
      const t = text.replace(/<[^>]+>/g, '').replace(/&rarr;/g, '').trim()
      return t ? `${t}: ${href}` : href
    })
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/(p|h1|h2|div|li|tr|ul)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&middot;/g, '-')
    .replace(/&rarr;/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export const templates = {
  pro_activated: (until: string) => ({
    subject: 'Pro is active - welcome aboard',
    html: shell(
      'Your Pro membership is active',
      `<p>Payment received - thank you. Pro runs until <b>${until}</b> and renews automatically.</p>
       <p>Unlocked: today's slips before kickoff, Model vs Market on every fixture, live win probabilities and kickoff alerts.</p>
       ${btn(`${SITE}/account`, 'Open your account')}`,
      'Membership'
    ),
  }),
  payment_past_due: (graceDays: number) => ({
    subject: 'Your Pro renewal did not go through',
    html: shell(
      'Renewal payment failed',
      `<p>We couldn't collect your renewal. Pro stays on for a ${graceDays}-day grace period while
       you sort it - usually an expired card or bank hiccup.</p>
       ${btn(`${SITE}/account`, 'Renew now')}`,
      'Membership'
    ),
  }),
  subscription_cancelled: () => ({
    subject: 'Your Pro membership has ended',
    html: shell(
      'Pro has ended',
      `<p>Your membership is now cancelled - no further charges. Everything free stays free:
       predictions, explanations, and the full public track record.</p>
       <p>Changed your mind?</p>${btn(`${SITE}/account`, 'Rejoin Pro')}`,
      'Membership'
    ),
  }),
  renewal_reminder: (until: string) => ({
    subject: 'Pro renews soon',
    html: shell(
      'Heads up - renewal coming',
      `<p>Your Pro membership renews on <b>${until}</b>. Nothing to do if you're staying -
       this is just the heads-up we'd want ourselves.</p>
       ${btn(`${SITE}/account`, 'Manage membership')}`,
      'Membership'
    ),
  }),
  referral_reward: (amountNgn: number) => ({
    subject: `You earned a \u20a6${amountNgn.toLocaleString('en-NG')} referral commission`,
    html: shell(
      'Referral commission earned',
      `<p>Someone you referred just went Pro - that's a <b>\u20a6${amountNgn.toLocaleString(
        'en-NG'
      )} commission</b> (10% of their payment) credited to your referral ledger. Payouts are
       settled from the admin ledger. Keep sharing your link from your account page.</p>
       ${btn(`${SITE}/account`, 'See your account')}`,
      'Referrals'
    ),
  }),
  // Owner-only operational mail from the outage watchdog (app/api/cron/watchdog).
  ops_alert: (details: string[], at: string) => ({
    subject: 'PitchOdds is not updating',
    html: shell(
      'The data pipeline needs attention',
      `<p>The hourly watchdog found a problem at ${at} (UTC):</p>
       <ul style="margin:0 0 12px;padding-left:18px">${details.map((d) => `<li style="margin-bottom:8px">${esc(d)}</li>`).join('')}</ul>
       <p>Until this is fixed the site keeps showing its last numbers. This alert repeats
       every 12 hours while the problem lasts, and you get one all-clear when it ends.</p>
       ${btn(`${SITE}/api/v1/health`, 'Open the health check')}`,
      'Owner alert'
    ),
  }),
  ops_recovered: (at: string) => ({
    subject: 'PitchOdds is updating again',
    html: shell(
      'All clear',
      `<p>As of ${at} (UTC) the database is reachable, predictions are fresh and finished
       matches are being scored. No action needed.</p>`,
      'Owner alert'
    ),
  }),
}

export async function sendEmail(
  to: string,
  tpl: { subject: string; html: string }
): Promise<void> {
  const host = process.env.SMTP_HOST?.trim()
  if (!host) return // SMTP not configured yet - wired dark on purpose
  try {
    const transport = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth: {
        user: process.env.SMTP_USER?.trim(),
        pass: process.env.SMTP_PASS?.trim(),
      },
    })
    await transport.sendMail({
      from: FROM,
      to,
      subject: tpl.subject,
      html: tpl.html,
      text: toText(tpl.html),
    })
  } catch {
    /* email is never allowed to break billing */
  }
}
