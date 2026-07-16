# PitchOdds — Supabase Auth email setup (SMTP + branded templates)

Auth emails (signup confirmation, magic link, password reset, email change) are sent by
**Supabase Auth**, not by our app — so the SMTP credentials in `.env` don't affect them.
They need to be configured once in the Supabase dashboard, in two parts.

## Part 1 — point Supabase Auth at your SMTP (5 min)

Dashboard → **Authentication** → **Emails** → **SMTP Settings** → enable **Custom SMTP**:

| Field | Value |
|---|---|
| Sender email | `hello@pitchodds.app` (must be a sender/domain verified in Mailrelay) |
| Sender name | `PitchOdds` |
| Host / Port / Username / Password | same Mailrelay credentials as in `.env` |
| Minimum interval | leave default |

This also lifts Supabase's harsh built-in rate limit (a handful of emails/hour) — required
for real signups.

## Part 2 — branded templates

Dashboard → **Authentication** → **Emails** → **Templates**. For each template below, set the
subject and replace the body HTML. Variables like `{{ .ConfirmationURL }}` are Supabase's —
keep them exactly as written.

> The **Magic Link** template includes `{{ .Token }}` (the 6-digit code) — this is what makes
> OTP sign-in work in the mobile app. Don't remove it.

---

### Template: Confirm signup

**Subject:** `Confirm your PitchOdds account`

```html
<div style="background:#070707;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#0f0f0e;border:1px solid #2a2a27;border-radius:16px;padding:32px;">
    <div style="font-size:24px;font-weight:800;color:#f4f4ef;letter-spacing:-0.5px;">
      Pitch<span style="color:#c6f135;">Odds</span>
    </div>
    <h1 style="color:#f4f4ef;font-size:20px;font-weight:800;margin:24px 0 8px;">Confirm your email</h1>
    <p style="color:#9a9a93;font-size:14px;line-height:22px;margin:0 0 24px;">
      One click and you're in — calibrated football probabilities, the reasoning behind them,
      and a track record that includes every miss.
    </p>
    <a href="{{ .ConfirmationURL }}"
       style="display:inline-block;background:#c6f135;color:#000000;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:999px;">
      Confirm my account
    </a>
    <p style="color:#9a9a93;font-size:12px;line-height:18px;margin:24px 0 0;">
      If the button doesn't work, paste this link into your browser:<br>
      <a href="{{ .ConfirmationURL }}" style="color:#c6f135;word-break:break-all;">{{ .ConfirmationURL }}</a>
    </p>
    <hr style="border:none;border-top:1px solid #2a2a27;margin:24px 0 16px;">
    <p style="color:#9a9a93;font-size:11px;line-height:16px;margin:0;">
      PitchOdds — statistics &amp; information, never betting advice. 18+.<br>
      Didn't create an account? You can safely ignore this email.
    </p>
  </div>
</div>
```

---

### Template: Magic Link

**Subject:** `Your PitchOdds sign-in link`

```html
<div style="background:#070707;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#0f0f0e;border:1px solid #2a2a27;border-radius:16px;padding:32px;">
    <div style="font-size:24px;font-weight:800;color:#f4f4ef;letter-spacing:-0.5px;">
      Pitch<span style="color:#c6f135;">Odds</span>
    </div>
    <h1 style="color:#f4f4ef;font-size:20px;font-weight:800;margin:24px 0 8px;">Sign in to PitchOdds</h1>
    <p style="color:#9a9a93;font-size:14px;line-height:22px;margin:0 0 24px;">
      Use the button on the web, or type the code into the app.
    </p>
    <a href="{{ .ConfirmationURL }}"
       style="display:inline-block;background:#c6f135;color:#000000;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:999px;">
      Sign me in
    </a>
    <p style="color:#9a9a93;font-size:13px;margin:24px 0 6px;">Your one-time code (for the mobile app):</p>
    <div style="background:#1b1b19;border:1px solid #2a2a27;border-radius:12px;padding:14px;text-align:center;">
      <span style="color:#c6f135;font-size:26px;font-weight:800;letter-spacing:8px;">{{ .Token }}</span>
    </div>
    <p style="color:#9a9a93;font-size:12px;line-height:18px;margin:16px 0 0;">
      This link and code expire shortly and can be used once.
    </p>
    <hr style="border:none;border-top:1px solid #2a2a27;margin:24px 0 16px;">
    <p style="color:#9a9a93;font-size:11px;line-height:16px;margin:0;">
      PitchOdds — statistics &amp; information, never betting advice. 18+.<br>
      Didn't request this? You can safely ignore it — nobody can sign in without it.
    </p>
  </div>
</div>
```

---

### Template: Reset Password

**Subject:** `Reset your PitchOdds password`

```html
<div style="background:#070707;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#0f0f0e;border:1px solid #2a2a27;border-radius:16px;padding:32px;">
    <div style="font-size:24px;font-weight:800;color:#f4f4ef;letter-spacing:-0.5px;">
      Pitch<span style="color:#c6f135;">Odds</span>
    </div>
    <h1 style="color:#f4f4ef;font-size:20px;font-weight:800;margin:24px 0 8px;">Reset your password</h1>
    <p style="color:#9a9a93;font-size:14px;line-height:22px;margin:0 0 24px;">
      Someone (hopefully you) asked to reset the password for {{ .Email }}.
    </p>
    <a href="{{ .ConfirmationURL }}"
       style="display:inline-block;background:#c6f135;color:#000000;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:999px;">
      Choose a new password
    </a>
    <p style="color:#9a9a93;font-size:12px;line-height:18px;margin:24px 0 0;">
      If the button doesn't work, paste this link into your browser:<br>
      <a href="{{ .ConfirmationURL }}" style="color:#c6f135;word-break:break-all;">{{ .ConfirmationURL }}</a>
    </p>
    <hr style="border:none;border-top:1px solid #2a2a27;margin:24px 0 16px;">
    <p style="color:#9a9a93;font-size:11px;line-height:16px;margin:0;">
      PitchOdds — statistics &amp; information, never betting advice. 18+.<br>
      Didn't request this? Ignore it and your password stays unchanged.
    </p>
  </div>
</div>
```

---

### Template: Change Email Address

**Subject:** `Confirm your new PitchOdds email`

```html
<div style="background:#070707;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#0f0f0e;border:1px solid #2a2a27;border-radius:16px;padding:32px;">
    <div style="font-size:24px;font-weight:800;color:#f4f4ef;letter-spacing:-0.5px;">
      Pitch<span style="color:#c6f135;">Odds</span>
    </div>
    <h1 style="color:#f4f4ef;font-size:20px;font-weight:800;margin:24px 0 8px;">Confirm your new email</h1>
    <p style="color:#9a9a93;font-size:14px;line-height:22px;margin:0 0 24px;">
      You asked to change your PitchOdds email from {{ .Email }} to {{ .NewEmail }}. Confirm to
      finish the switch.
    </p>
    <a href="{{ .ConfirmationURL }}"
       style="display:inline-block;background:#c6f135;color:#000000;font-size:14px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:999px;">
      Confirm new email
    </a>
    <hr style="border:none;border-top:1px solid #2a2a27;margin:24px 0 16px;">
    <p style="color:#9a9a93;font-size:11px;line-height:16px;margin:0;">
      PitchOdds — statistics &amp; information, never betting advice. 18+.<br>
      Didn't request this? Ignore this email and contact us.
    </p>
  </div>
</div>
```

---

## After saving

1. **Test signup** with a fresh address (e.g. a yopmail one) — the email should arrive from
   `hello@pitchodds.app` with the dark branded card. Check it lands in the **inbox**, not spam,
   on a real Gmail account too.
2. **Test the mobile OTP**: request a sign-in code in the app — the 6-digit code block comes
   from the Magic Link template's `{{ .Token }}`.
3. If inbox placement disappoints, confirm SPF and DKIM records for pitchodds.app are the ones
   Mailrelay specifies (Mailrelay dashboard → sender domains).

The app's own transactional emails (Pro receipts, renewal reminders, referral rewards) use the
`SMTP_*` values from env and are already branded in code (`web/lib/emails.ts`) — remember those
credentials must ALSO be set in Vercel env vars and GitHub Actions secrets, not just local
`.env`.
