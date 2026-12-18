# BCM Dual-Application Data Consistency Contract

## Product boundary

BCM Management System and BCM POS are two independently deployed applications over one BCM Core/Supabase business data authority. They are not two independent accounting systems and must not maintain separate authoritative copies of stock, sales, payment, or financial facts.

- **BCM Management System:** owns business administration, inventory control, accounting, profit/loss, margin, Brand payable/settlement, reconciliation, audit, and management reporting.
- **BCM POS:** owns the cashier workflow: product lookup, barcode scan, cart, checkout request, cashier shift interaction, payment input, receipt, stock visibility, and cashier-friendly operational sales summary.
- **BCM Core/database:** owns the canonical product, price, stock ledger, sale, sale-line, payment, allocation, journal, and settlement records.

## Authority per domain (who may write, who only reads)

| Domain | Single source of truth | The other application |
| --- | --- | --- |
| Master product, variant, brand, brand contract | BCM Core (Management) | POS reads `brands`, `brand_contracts`, `products`, `product_variants`; never writes |
| Selling price | BCM Core: `add_variant_price` (owner only, effective-dated, append-only) | POS reads `variant_active_prices`; Core re-prices every sale on the server |
| Inventory | BCM Core stock ledger (goods receipt inspection, sale finalization, returns) | POS reads `sellable_inventory_balances`; never writes |
| Sales transaction | BCM Core `sales`, `sale_lines`, `sale_events`, created by POS through `create_sale_draft_pos` | POS reads back its own sales; the owner sees all |
| Payment | BCM Core: `record_sale_payment`; non-cash verified only by the owner through `reconcile_unknown_sale_payment` | POS records the attempt, never marks non-cash as paid |
| Accounting, profit/loss, Brand settlement | BCM Core journals, shown in Management only | POS shows none of it; its day summary is computed by Core |
| Returns, cancellations | BCM Core (`request_customer_return`, `approve_customer_return`, `record_customer_refund_payout`, `cancel_unpaid_sale`) | POS has no screen for them yet |

"Cloning" the cashier application therefore never copies data or authority: both applications are separate code bases over
one database whose rules (RLS, RPCs, triggers) live in Core.

## How the two applications stay synchronized

There is no replication, queue or sync daemon, so there is nothing that can loop or diverge:

- **Core → POS**: the POS polls Core read models (stock and sales every 10 s, catalogue and prices every 60 s; Realtime
  only if Core publishes the tables). A change made in Management is visible on the next poll; a sale is always priced by the
  server, so a stale screen can delay what the cashier *sees* but cannot change what the customer is *charged*.
- **POS → Core**: the POS writes only through idempotent RPCs. Every transaction carries a traceable identity:
  `client_transaction_id` (terminal) and a payload-bound idempotency key for the draft, an idempotency key for each
  payment, the server-assigned `transaction_number`, and the append-only `sale_events` trail (who did what, when).
- **Version tracking**: the contract id/version, `schema_revision`, `minimum_schema_revision`, the advertised capabilities
  and read-model columns are checked at start-up; a mismatch stops the terminal instead of guessing.
- **Retry and recovery**: the idempotency identities are saved before a request leaves the terminal. After a crash or lost
  response the same request is replayed; the server returns the original record (`replayed: true`) and never repeats the
  payment, the stock deduction or the journal.
- **Reconciliation**: Core exposes `get_pos_operational_sales_summary` (gross, verified tender, `payment_totals_reconciled`);
  the integration suite checks stock, journals, payments and the 85:15 split after every scenario.

## One event, one authoritative fact

A POS checkout submits an idempotent request to Core. Core validates the current price, stock, cashier session, discount authority, and payment lifecycle. Only Core finalization posts stock consumption and accounting journals. POS does not create journal entries or calculate the authoritative 85:15 allocation.

Both applications read the same canonical tables/read models. A successful sale is therefore not copied from a POS database into a separate Management database; it is committed once in Core and becomes visible to both applications under their RLS permissions.

## Shared reporting without cashier accounting complexity

The operational POS summary is **computed by Core** (`get_pos_operational_sales_summary`, migration 028) from the canonical `sales`, `sale_payments`, `sale_lines` and the owner's payment reconciliations, using the same visibility rules as the cashier's own sales; the POS only displays it (and refuses to show zeros if the payload is malformed). Stock visibility is derived from `sellable_inventory_balances`. It includes paid/finalized sales, verified tender totals (including non-cash tenders the owner reconciled), and sold unit quantities. It intentionally excludes profit, margin, Brand payable, settlement, and journal details; those remain in Management.

Management's financial reports remain ledger/journal-derived. For identical date range, outlet, transaction status, and authorization scope, operational sales facts must reconcile to the same Core records in both applications. Financial measures such as profit and margin are management-only and must not be fabricated or approximated in POS.

RLS remains authoritative: a cashier can see only the sales permitted by their account (including their own cashier sales where applicable), while an owner/authorized manager can see the wider organization scope. The applications must never widen access just to make two screens look identical.

## Freshness and recovery

POS polls the Core read models every 10 seconds for stock/sales/payment changes and every 60 seconds for catalog/prices. It also subscribes to Supabase Realtime, but Core does not publish any table to `supabase_realtime` yet, so today the subscriptions are inert and polling is the only mechanism. Polling is never a second source of truth. The UI displays its last successful synchronization time. If disconnected, the UI must identify the data as last-synced/stale and must not accept checkout or claim a new transaction was committed.

## No silent divergence

- Do not store an independently authoritative stock quantity or sales total in browser storage.
- Local offline data is an uncommitted draft/intent only.
- Reuse the same transaction IDs/idempotency keys for retry after ambiguous responses.
- Never post stock or journals from POS.
- Never repair mismatches by rewriting historical financial records. Use approved reversal/adjustment workflows in Core.
- Any future aggregate/report RPC must enforce the same RLS/permission scope and be tested against the underlying canonical records.

## Current implementation scope

v0.18.2 makes the checkout amount server-authoritative, reads every list completely, and takes the day summary from Core (Core migration 028). It adds no data store to the POS. The behaviour above is proven by the integration tests in `tests/integration/` (real POS modules against the real Core schema on PostgreSQL). Hosted Supabase staging, the real PostgREST `max_rows` setting, the Realtime publication, a Netlify production build and cashier devices remain acceptance items.
