# POS ↔ Core integration tests

These tests run the **real POS modules** (`src/lib/coreReadModels.mjs`, `checkoutFlow.mjs`, `saleTotalGuard.mjs`,
`paginate.mjs`, `operationalSalesSummary.mjs`, and the real `src/lib/bcmContract.ts`) against the **real BCM Core
schema**: every Core migration is replayed into a throw-away PostgreSQL database and the POS talks to it as the
non-privileged `authenticated` role, with RLS and grants in force. BCM Core owns the schema, so the test kit
(`createTestDatabase`, `seedStore`, `ledgerViolations`, …) lives in the Core repository and is imported from there.

## Run them

```bash
# 1. a disposable PostgreSQL server (NOT a Supabase project; the kit refuses anything that looks like one)
docker run --rm -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:17
# 2. BCM Core checked out next to this repository, with `npm install` done (it provides `pg`)
#    default location: ../bogorskatepark-sempur  (or set BCM_CORE_REPO_PATH)
# 3.
BCM_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npm run test:integration
```

The Core checkout must contain migration 028 (schema revision 26). CI does the same on PostgreSQL 17 and selects the Core
revision through the repository variable `BCM_CORE_REF` (default `main`).

## What each file proves

| File | Proves |
| --- | --- |
| `server-authority.test.mjs` | F1: the amount collected is the server's `amount_due`. A stale price never leaves a stuck partial payment; a price change is shown to the cashier before any money is recorded. |
| `catalog-reads.test.mjs` | F3: the catalogue, prices, stock and sale lines are read completely even when PostgREST caps a response (`max_rows` 1, 2, 3 and 1000), and the v0.18.1 read demonstrably lost rows. Also: new product, stock, price change, scheduled price, ended brand contract and the one-active-store rule reach the terminal. |
| `daily-summary.test.mjs` | F2: the day summary comes from Core; a reconciled QRIS/transfer sale no longer raises a false "totals do not match" alarm (the v0.18.1 derivation is kept inline as a regression anchor and *does* raise it for the same data). |
| `handshake.test.mjs` | The POS stops (fails closed) for 20 kinds of broken Core: older revision, other contract version or newer required client, changed 85:15 split, offline flags, weakened retry policy, missing RPC / capability / read model / column / enum value (and deliberately still accepts a Core that no longer publishes `product_prices`, which the POS no longer reads). Also compares the POS with Core's own embedded cashier adapter, checks that the contract tells the truth (RPCs exist and are executable only by signed-in users; every advertised column exists and is readable), and that non-operators and anonymous users are refused. |
| `end-to-end.test.mjs` | A product created in Core appears on the terminal; a terminal sale is booked in Core exactly once (sale, payment, stock, 85:15 journal, audit trail); a price change in Core is what the next sale is charged; a crash or a lost response around payment/finalize is recovered with no duplicate payment, stock deduction or journal; two terminals at once never duplicate or lose a sale; the books stay consistent (`ledgerViolations`). |

## How sure are these tests?

Each guard was checked by **mutation**: the production code was temporarily broken (the guard removed, the pending sale
ignored, a wrong amount recorded) and the suite had to go red. The `minimum_client_contract_version` check, the
pending-sale reuse, the "resume a sale whose payment is already recorded" rule and the "pay exactly the server amount"
rule were all detected.

## What they do not prove

- The PostgREST double reproduces `max_rows`, exact counts and `416` on a range past the end, but it is not PostgREST.
  Whether the hosted project's real `max_rows` matches (default 1000) is a staging check.
- Supabase Auth, Realtime and Storage services are not running; the database-level storage policies are.
- Browser behaviour, receipt printing and hardware are out of scope. Nothing here replaces cashier-device acceptance.
