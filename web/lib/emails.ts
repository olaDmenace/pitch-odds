// Transactional email templates + sender. Provider-agnostic by design: any SMTP relay
// (Mailrelay today) via SMTP_* env vars - switching providers is an env change, never a code
// change. Dormant until SMTP_HOST exists, so every trigger point is wired and lights up on
// configuration. One shared shell keeps everything on-brand; every template ends honestly.
import nodemailer from 'nodemailer'

const FROM = process.env.EMAIL_FROM ?? 'PitchOdds <hello@pitchodds.app>'
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitchodds.app'

// Email clients cannot read CSS variables, so the brand colours are literal here: the light
// "Matchday" palette (page #F3F2EE, card #FFFFFF, ink #0E0E0E, signal #FF4B1F, hero #FDCD04).
function shell(title: string, bodyHtml: string): string {
  return `<!doctype html><body style="margin:0;background:#F3F2EE;font-family:Arial,Helvetica,sans-serif;color:#0E0E0E">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="font-size:24px;font-weight:800;letter-spacing:.5px;text-transform:uppercase">Pitch<span style="color:#FF4B1F">Odds</span></div>
    <div style="margin-top:20px;background:#FFFFFF;border-radius:16px;padding:24px">
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.2;text-transform:uppercase;letter-spacing:.3px">${title}</h1>
      <div style="font-size:14.5px;line-height:1.6;color:#0E0E0E">${bodyHtml}</div>
    </div>
    <p style="margin-top:16px;font-size:11.5px;line-height:1.5;color:#5F5E59">
      Football predictions with a public, scored record - never betting advice. 18+.
      <a href="${SITE}" style="color:#C9340E">pitchodds</a> ·
      <a href="${SITE}/account" style="color:#5F5E59">manage account</a>
    </p>
  </div></body>`
}

const btn = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:14px;background:#0E0E0E;color:#F3F2EE;font-weight:700;text-transform:uppercase;letter-spacing:.6px;font-size:13px;padding:13px 20px;border-radius:10px;text-decoration:none">${label} &rarr;</a>`

export const templates = {
  pro_activated: (until: string) => ({
    subject: 'Pro is active - welcome aboard',
    html: shell(
      'Your Pro membership is active',
      `<p>Payment received - thank you. Pro runs until <b>${until}</b> and renews automatically.</p>
       <p>Unlocked: today's picks and slips before kickoff, Model vs Market on every fixture, live win probabilities and kickoff alerts.</p>
       ${btn(`${SITE}/account`, 'Open your account')}`
    ),
  }),
  payment_past_due: (graceDays: number) => ({
    subject: 'Your Pro renewal did not go through',
    html: shell(
      'Renewal payment failed',
      `<p>We couldn't collect your renewal. Pro stays on for a ${graceDays}-day grace period while
       you sort it - usually an expired card or bank hiccup.</p>
       ${btn(`${SITE}/account`, 'Renew now')}`
    ),
  }),
  subscription_cancelled: () => ({
    subject: 'Your Pro membership has ended',
    html: shell(
      'Pro has ended',
      `<p>Your membership is now cancelled - no further charges. Everything free stays free:
       predictions, explanations, and the full public track record.</p>
       <p>Changed your mind?</p>${btn(`${SITE}/account`, 'Rejoin Pro')}`
    ),
  }),
  renewal_reminder: (until: string) => ({
    subject: 'Pro renews soon',
    html: shell(
      'Heads up - renewal coming',
      `<p>Your Pro membership renews on <b>${until}</b>. Nothing to do if you're staying -
       this is just the heads-up we'd want ourselves.</p>
       ${btn(`${SITE}/account`, 'Manage membership')}`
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
       ${btn(`${SITE}/account`, 'See your account')}`
    ),
  }),
  // Owner-only operational mail from the outage watchdog (app/api/cron/watchdog).
  ops_alert: (details: string[], at: string) => ({
    subject: 'PitchOdds is not updating',
    html: shell(
      'The data pipeline needs attention',
      `<p>The hourly watchdog found a problem at ${at} (UTC):</p>
       <ul>${details.map((d) => `<li style="margin-bottom:8px">${d}</li>`).join('')}</ul>
       <p>Until this is fixed the site keeps showing its last numbers. This alert repeats
       every 12 hours while the problem lasts, and you get one all-clear when it ends.</p>
       ${btn(`${SITE}/api/v1/health`, 'Open the health check')}`
    ),
  }),
  ops_recovered: (at: string) => ({
    subject: 'PitchOdds is updating again',
    html: shell(
      'All clear',
      `<p>As of ${at} (UTC) the database is reachable, predictions are fresh and finished
       matches are being scored. No action needed.</p>`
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
    await transport.sendMail({ from: FROM, to, subject: tpl.subject, html: tpl.html })
  } catch {
    /* email is never allowed to break billing */
  }
}
