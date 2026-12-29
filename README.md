# Tuition centre

A website for running a small tuition centre day to day: students, classes, registers, fees, fee follow-up, lecturer hours and pay, running costs, and email and WhatsApp messages. Six roles each get their own view.

- `web/` is the website. Plain HTML, CSS and JavaScript, with no build step.
- `supabase/` is the database, its access rules, and the functions that send messages and invitations.
- `tests/` checks both.
- `CLAUDE.md` tells Claude how this project works, so you can ask for changes in plain English.

## Who can do what

| | Manager | Admin | Receptionist | Accounts | Lecturer | Student |
|---|---|---|---|---|---|---|
| Students | edit | edit | edit | view | names in own classes | own record |
| Courses and classes | edit | edit | view | view on student pages | own | own |
| Registers | yes | yes | yes | no | own classes | own attendance |
| Fees | all, refund, cancel | view | take payments | all, refund, cancel | no | own |
| Fee follow-up | yes | view | yes | yes | no | no |
| Lecturer hours and pay | approve, pay | no | no | approve, pay | own | no |
| Running costs, money report | yes | no | no | yes | no | no |
| Messages | yes | yes | yes | yes | own | own |
| Staff logins | yes | no | no | no | no | no |

The database enforces this table. Hiding a button on the website is only for tidiness.

## Try it on your computer

    cd web
    python3 -m http.server 8000

Open http://localhost:8000 and sign in. To see the demo with made-up people instead, empty `supabaseUrl` in `web/js/config.js`. Opening `index.html` by double-clicking does not work, because browsers block it.

## Go live

**1. Supabase: done.** The project `tuition-centre` (London) has the tables, access rules and functions, and `web/js/config.js` points to it.

**2. First manager: done.** Sign in with the login you made in Supabase. To add another manager, use Invite staff on the Team page.

**3. Turn off public sign-ups** in the dashboard, under Authentication. People join by invitation only.

**4. Put the website online.** Any static host works (Cloudflare Pages, Netlify, Vercel): use the `web` folder with no build command. For GitHub Pages, set Pages to "GitHub Actions" in the repository settings and add a repository variable `DEPLOY_PAGES` with the value `true`. On a free GitHub plan, Pages needs a public repository.

**5. Tell Supabase the address.** Under Authentication, URL Configuration, set the Site URL to your website address and add it to the redirect URLs. Invitation links do not work until this is done. Then invite everyone else from the website.

**6. GitHub: done.** This repository. The tests run on every change.

**7. Email and WhatsApp.** Follow [docs/MESSAGING.md](docs/MESSAGING.md). Until then, "Open in WhatsApp" and "Open in email app" work from each unsent message.

## Good to know

- Students must be 16 or over. Under 18s need a parent or guardian contact. There is no upper limit.
- Saving a register logs the lecturer's teaching hours, ready to approve.
- Payments are never edited or deleted. A mistake is corrected with a refund, so the record stays complete.
- The site records payments; it does not take card payments. Lecturer pay is hours times rate, before tax.
- Screens show the last 180 days of registers and 90 days of messages. Older records stay in the database.
- You will hold personal data, some of it about 16 and 17 year olds. In the UK, check your duties with the ICO, and note that the project is on Supabase's free plan: check its limits on backups and on pausing unused projects before you rely on it.

## Tests

`tests/db.sh` needs Postgres 16. `node tests/site.mjs` also needs Playwright (`npm install playwright && npx playwright install chromium`). GitHub runs both on every change.
