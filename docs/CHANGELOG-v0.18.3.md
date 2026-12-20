# BCM POS v0.18.3 — terminal sign-out no longer revokes the other application's session

Compatible with BCM Core v0.7.23 and v0.7.24 (`bcm.pos` v1, schema revision 26). No contract change.

## Fixed

- **Sign-out scope.** BCM CORE and BCM POS share one Supabase Auth project. The terminal called `supabase.auth.signOut()`, whose
  default scope is `global`: per the Supabase Auth documentation it revokes every session (refresh token) of that user, so a
  person signed in to both applications lost the BCM Core session too, as soon as its access token needed refreshing. The
  terminal now calls `signOut({ scope: 'local' })`, ending only this terminal's session. (Documented library behaviour; not
  exercised against the hosted project.)
- **Visible failure.** If the sign-out request fails, the cashier now sees `Keluar gagal: …` and stays signed in instead of the
  failure being ignored.
- Unchanged and covered by a test: sign-out is still refused while a BCM transaction is pending, so the idempotency identity of an
  unfinished payment cannot be lost.

## CI

- The integration job installs Core with `npm ci` when Core has a lockfile (Core v0.7.24 and later) and falls back to
  `npm install` for older revisions.
- A second integration step runs the same 70 tests with `BCM_TEST_DEFAULT_PRIVILEGES=hosted`, which makes Core ≥ 0.7.24 replay
  its migrations with hosted-like default privileges (nothing for `anon`, no `DELETE`/`TRUNCATE`), proving the POS needs no
  privilege beyond those the live project grants. On an older Core the variable is ignored.

## Not changed

Payment, finalization, idempotency, pagination and the day summary (v0.18.2). Nothing was built, deployed or written to Supabase.
