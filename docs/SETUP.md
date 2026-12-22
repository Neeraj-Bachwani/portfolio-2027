# Setup

What the site needs outside the code. Secrets go in Vercel (Project, Settings,
Environment Variables) and in `.env.local` on your computer, never in Git, and
never with a `NEXT_PUBLIC_` name.

## Environment variables

| Name | Needed for | Required |
| --- | --- | --- |
| `SUPABASE_URL` | Notebook, inquiries, archive | yes |
| `SUPABASE_SECRET_KEY` | Storing notebook pages and inquiries (server only) | yes |
| `SUPABASE_PUBLISHABLE_KEY` | Signing in to the archive | yes |
| `UNBUILT_HASH_SECRET` | Rate limits without storing anyone's IP address | yes |
| `RESEND_API_KEY` | The email alert for a new inquiry | for alerts |
| `INQUIRY_ALERT_FROM` | A sender on your own domain, if you ever have one | no |
| `SITE_URL` | The public address, if it's no longer specimen-nb.vercel.app | no |

After changing one in Vercel, redeploy: a running deployment keeps the old values.

## Email alerts (Resend)

Every new inquiry is stored first. Then an email goes to the address in
`src/content/contact.ts`. Pressing Reply in Gmail answers the visitor.

1. Sign up at <https://resend.com> **with specimen.nb.studio@gmail.com**. This
   matters: without a domain of your own, Resend delivers only to the address
   the account is registered with.
2. In Resend, open API Keys and create one. Permission: **Sending access**.
3. In Vercel, add it as `RESEND_API_KEY` for Production (and Preview if you want
   alerts from previews). Mark it Sensitive. Redeploy.
4. Send yourself an inquiry through the site. If the email lands in Spam, open it
   and choose "Not spam" once.

Limits of the free plan: 100 emails a day, 3,000 a month. The sender is
`onboarding@resend.dev`, which Resend intends for testing, and it can't write to
anyone but you. Visitors therefore get no confirmation email, only the stamp on
the page. With a domain of your own, verify it in Resend and set
`INQUIRY_ALERT_FROM`, for example `SPECIMEN <hello@your-domain.com>`.

If an alert can't be sent, the inquiry is still in the archive, marked
"No email alert", and the next inquiry within three days tries it again.

## Database

Migrations are in `supabase/migrations`, in order. All of them only add things.
`20261222000000_inquiries.sql` holds the contact form's table.

## Résumé

Edit `docs/resume/content.mjs`, then run `npm run resume` (it uses the Chrome or
Edge on your computer). It writes the PDF that the site offers, `public/Neeraj_Bachwani_Resume.pdf`.

## Icon and sharing picture

- `src/app/icon.svg`, `src/app/favicon.ico`, `src/app/apple-icon.png`, `public/icons/`
- `src/app/(site)/opengraph-image.jpg` and its description in `opengraph-image.alt.txt`

Titles and descriptions for search engines are in `src/content/site.ts`.
