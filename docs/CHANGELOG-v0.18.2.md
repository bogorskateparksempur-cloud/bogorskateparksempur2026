# BCM POS v0.18.2 — server-authoritative checkout, complete reads, Core-computed day summary

Requires **BCM Core v0.7.23** (`bcm.pos` v1, schema revision **26**, migrations 026–028 applied). Against an older Core the
handshake fails closed and the terminal does not open.

## Fixed

- **F1 — the terminal collected its own total.** The payment amount came from the cart on the screen. If a price changed in
  Core between loading the catalogue and pressing "Bayar", a price rise left a partial payment that blocked closing the shift
  and could not be cancelled, and a price drop was refused by the server. The terminal now reads the draft back from Core and
  collects exactly the server's `amount_due` (`src/lib/checkoutFlow.mjs`, `saleTotalGuard.mjs`). When the server total differs
  from the screen, **no payment is recorded**: the cashier sees the corrected total and confirms it with the customer.
  `takePayment` has no amount parameter, so the code can no longer record a different amount.
- **F2 — false "payment totals do not match" alarm.** The day summary was derived from `sale_payments` rows with status
  `paid`, but a QRIS/transfer payment that the owner reconciled stays `unknown` in that table; the cashier cannot read the
  reconciliation. Every day with a reconciled non-cash sale therefore showed a false alarm. The summary now comes from the
  Core RPC `get_pos_operational_sales_summary` (migration 028), which counts the verified tender correctly under the same
  visibility rules as the cashier's own sales.
- **F3 — silent truncation at 1,000 rows.** The price history was read unpaginated (append-only, grows with every price
  change) and other reads treated "a short page" as "the last page"; PostgREST caps a response at `max_rows`, so a larger
  catalogue lost products or showed old prices. Prices now come from the one-row-per-variant view `variant_active_prices`,
  and every list is read with count-verified pagination (`src/lib/paginate.mjs`) that retries or fails rather than returning
  a partial list.
- The handshake did not check `minimum_client_contract_version`, which Core's own embedded cashier adapter does. It now
  refuses a Core that demands a newer client.

## Changed

- Contract floor: schema revision **26** (was 25). The POS now requires the read models `brands`, `brand_contracts` and
  `variant_active_prices` (it already read them without declaring them) and the RPC `get_pos_operational_sales_summary`.
  `product_prices` is no longer a POS requirement.
- `src/App.tsx` was refactored so checkout, reads and the day summary run through the same modules the integration tests
  execute; behaviour of printing, shift handling and pending-attempt recovery is unchanged.
- `tsconfig.app.json`: removed `erasableSyntaxOnly` (not supported by the pinned TypeScript 5.7.2; the build failed on it).
- The committed `package-lock.json` is a real lockfile from the public npm registry; CI installs with `npm ci`.

## Added

- 5 integration test files (70 tests) that run the real POS modules against the real Core schema; see
  `tests/integration/README.md`. A CI job runs them on PostgreSQL 17.
- Unit tests for pagination, the sale-total guard, the checkout flow, the Core read models and the CI configuration.

## Not changed / still open

- The POS has no returns or cancellation screen; those are done in BCM Management (`request_customer_return`,
  `approve_customer_return`, `cancel_unpaid_sale`).
- A draft does not reserve stock. If two terminals sell the last unit, the second sale stays `pending_payment` with its cash
  recorded and cannot be cancelled or closed from the cashier side until stock is added. See Core
  `docs/RESIDUAL_RISKS_v0.7.23.md`.
- Realtime subscriptions are inert until Core publishes the tables to `supabase_realtime`; freshness relies on polling
  (10 s stock/sales, 60 s catalogue/prices).
- A QRIS/transfer sale is not final at the counter. The owner reconciles it in BCM Management and the sale is then finalized;
  stock is deducted and the sale counted only at finalization.
- Live Supabase staging, real PostgREST settings, devices, printer hardware and Netlify have not been exercised.
