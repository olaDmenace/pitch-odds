// Transactional email templates + sender. Provider-agnostic by design: any SMTP relay
// (Mailrelay today) via SMTP_* env vars — switching providers is an env change, never a code
// change. Dormant until SMTP_HOST exists, so every trigger point is wired and lights up on
// configuration. One shared shell keeps everything on-brand; every template ends honestly.
import nodemailer from 'nodemailer'

const FROM = process.env.EMAIL_FROM ?? 'PitchOdds <hello@pitchodds.app>'
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://pitch-odds.vercel.app'

function shell(title: string, bodyHtml: string): string {
  return `<!doctype html><body style="margin:0;background:#0f0f0e;font-family:Arial,Helvetica,sans-serif;color:#f4f4ef">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px">
    <div style="font-size:22px;font-weight:800">Pitch<span style="color:#c6f135">Odds</span></div>
    <div style="margin-top:20px;background:#1b1b19;border:1px solid #2a2a27;border-radius:14px;padding:24px">
      <h1 style="margin:0 0 12px;font-size:19px">${title}</h1>
      <div style="font-size:14px;line-height:1.6;color:#d9d9d2">${bodyHtml}</div>
    </div>
    <p style="margin-top:16px;font-size:11px;color:#9a9a93">
      Calibrated probabilities with an honest public record — never betting advice.
      <a href="${SITE}" style="color:#c6f135">pitchodds</a> ·
      <a href="${SITE}/account" style="color:#9a9a93">manage account</a>
    </p>
  </div></body>`
}

const btn = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:14px;background:#c6f135;color:#15180a;font-weight:700;padding:10px 18px;border-radius:10px;text-decoration:none">${label}</a>`

export const templates = {
  pro_activated: (until: string) => ({
    subject: 'Pro is active — welcome aboard 🎉',
    html: shell(
      'Your Pro membership is active',
      `<p>Payment received — thank you. Pro runs until <b>${until}</b> and renews automatically.</p>
       <p>Unlocked: Model vs Market on every fixture, API keys with higher limits, and alerts.</p>
       ${btn(`${SITE}/account`, 'Open your account')}`
    ),
  }),
  payment_past_due: (graceDays: number) => ({
    subject: 'Your Pro renewal did not go through',
    html: shell(
      'Renewal payment failed',
      `<p>We couldn't collect your renewal. Pro stays on for a ${graceDays}-day grace period while
       you sort it — usually an expired card or bank hiccup.</p>
       ${btn(`${SITE}/account`, 'Renew now')}`
    ),
  }),
  subscription_cancelled: () => ({
    subject: 'Your Pro membership has ended',
    html: shell(
      'Pro has ended',
      `<p>Your membership is now cancelled — no further charges. Everything free stays free:
       predictions, explanations, and the full public track record.</p>
       <p>Changed your mind?</p>${btn(`${SITE}/account`, 'Rejoin Pro')}`
    ),
  }),
  renewal_reminder: (until: string) => ({
    subject: 'Pro renews soon',
    html: shell(
      'Heads up — renewal coming',
      `<p>Your Pro membership renews on <b>${until}</b>. Nothing to do if you're staying —
       this is just the honest heads-up we'd want ourselves.</p>
       ${btn(`${SITE}/account`, 'Manage membership')}`
    ),
  }),
  referral_reward: (amountNgn: number) => ({
    subject: `You earned a \u20a6${amountNgn.toLocaleString('en-NG')} referral commission 🎁`,
    html: shell(
      'Referral commission earned',
      `<p>Someone you referred just went Pro — that's a <b>\u20a6${amountNgn.toLocaleString(
        'en-NG'
      )} commission</b> (10% of their payment) credited to your referral ledger. Payouts are
       settled from the admin ledger. Keep sharing your link from your account page.</p>
       ${btn(`${SITE}/account`, 'See your account')}`
    ),
  }),
}

export async function sendEmail(
  to: string,
  tpl: { subject: string; html: string }
): Promise<void> {
  const host = process.env.SMTP_HOST?.trim()
  if (!host) return // SMTP not configured yet — wired dark on purpose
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
