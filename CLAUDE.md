# Working on this project

A tuition centre's live system. The owner is not necessarily a developer: explain changes in plain words.

## Layout
- `web/js/config.js` settings. `logic.js` calculations only. `supabase.js` real data. `demo.js` the same functions with made-up data. `views.js` one function per screen. `actions.js` what buttons do. `ui.js` forms, tables, escaping. `app.js` sign-in, navigation, drawing.
- `supabase/migrations/` schema first, then access rules and actions. `supabase/functions/` sending, invitations, WhatsApp replies.

## Live setup
Supabase project `tuition-centre`, ref `rdhyowqqcucrmwlpwoxi`, London, free plan. Tables, access rules and all three functions are deployed.

## Rules
1. Security lives in the database. A new table needs row level security, explicit grants, and tests in `tests/access_test.sql` for who can *and cannot* use it.
2. Never edit a migration that has been pushed to Supabase. Both files there now are live. Add a new file with a later timestamp. If you apply it through the Supabase connector, rename the file to the version that `list_migrations` reports.
3. Steps that must all succeed together (enrol and bill, register and hours, hours and payment) belong in one database function.
4. Never delete or edit payments. Correct with a negative payment.
5. Build HTML only with the `html` template in `ui.js`. It escapes values. Never join strings into `innerHTML`.
6. Pay rates stay in `lecturer_rates`, apart from `lecturers`, so admin and reception cannot see them. Lecturers get student names only, through `my_class_roster`.
7. No secret keys in `web/`. Secrets go in Supabase function secrets.
8. When you change data or a role's access, change `demo.js` to match.
9. Use `today()` from `logic.js` and `private.today()` in SQL. Both use London time.
10. No build step and no packages in `web/`, unless the owner agrees.

## Before you finish
Run `tests/db.sh` and `node tests/site.mjs`. For a new feature, add a step to `site.mjs`. Work on a branch and open a pull request. Ask before running anything against the live database.

## Not built yet
Online card payments, student document uploads, course materials and homework, PAYE or tax calculations.
