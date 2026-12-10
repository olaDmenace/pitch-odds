# Sign-in email templates

Supabase sends these (confirm signup, magic link, password reset, email change, invite).
They are not read from this folder: Supabase keeps its own copy, so after changing a file
here, paste it into the dashboard under **Authentication > Emails > Templates**.

| File | Dashboard template | Subject to set |
|---|---|---|
| `confirm_signup.html` | Confirm signup | Confirm your email - PitchOdds |
| `magic_link.html` | Magic link | Your sign-in link - PitchOdds |
| `reset_password.html` | Reset password | Reset your password - PitchOdds |
| `change_email.html` | Change email address | Confirm your new email - PitchOdds |
| `invite.html` | Invite user | You are invited to PitchOdds |

Variables used: `{{ .ConfirmationURL }}`, `{{ .Token }}` (the six-digit code, shown on confirm
signup and magic link), `{{ .SiteURL }}`, `{{ .Email }}`, and `{{ .NewEmail }}` on the email-change
template. Leave them exactly as written.

The frame (wordmark, title, block, footer) is the same one used by the weekly digest
(`model/src/pitchodds/digest.py`) and the membership emails (`web/lib/emails.ts`). The files
here were generated from `digest.shell`, so a change to the frame belongs in all three.

Rules that apply to every email: light theme only, no bookmaker links, no provider branding,
and the footer keeps the "not betting advice. 18+" line.
