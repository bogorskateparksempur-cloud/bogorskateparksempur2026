# BCM POS v0.18.3 test results

Run on 2026-12-20 (Node 22.23.5, PostgreSQL 16.15, dependencies installed with `npm ci` from the committed lockfile). Nothing
was built, deployed or written to a Supabase project.

| Check | Result |
| --- | --- |
| `npm test` | **108 passed, 0 failed** (105 from v0.18.2 + 3 sign-out tests) |
| New `tests/auth-local-signout.test.mjs` mutation check | restoring the global `signOut()` makes 2 of 3 tests fail; restoring the fix passes 3/3 |
| `npm run test:integration` against BCM Core v0.7.24 (`fix/core-security-data-integrity`, 31 migrations), legacy default privileges | **70 passed, 0 failed** |
| Same with `BCM_TEST_DEFAULT_PRIVILEGES=hosted` (hosted-like default privileges) | **70 passed, 0 failed** |
| Typecheck without emit (`tsc -p tsconfig.app.json --noEmit`) | 0 errors |
| `npm run build` | **not run** (owner instruction: do not build yet) |

## Not verified

PostgreSQL 17 locally (CI job), hosted Supabase, the sign-out behaviour against hosted Auth, devices, the physical printer,
Netlify deployment.
