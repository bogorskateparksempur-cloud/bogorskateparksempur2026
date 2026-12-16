# BCM Dual-Application Data Consistency Contract

## Product boundary

BCM Management System and BCM POS are two independently deployed applications over one BCM Core/Supabase business data authority. They are not two independent accounting systems and must not maintain separate authoritative copies of stock, sales, payment, or financial facts.

- **BCM Management System:** owns business administration, inventory control, accounting, profit/loss, margin, Brand payable/settlement, reconciliation, audit, and management reporting.
- **BCM POS:** owns the cashier workflow: product lookup, barcode scan, cart, checkout request, cashier shift interaction, payment input, receipt, stock visibility, and cashier-friendly operational sales summary.
- **BCM Core/database:** owns the canonical product, price, stock ledger, sale, sale-line, payment, allocation, journal, and settlement records.

## One event, one authoritative fact

A POS checkout submits an idempotent request to Core. Core validates the current price, stock, cashier session, discount authority, and payment lifecycle. Only Core finalization posts stock consumption and accounting journals. POS does not create journal entries or calculate the authoritative 85:15 allocation.

Both applications read the same canonical tables/read models. A successful sale is therefore not copied from a POS database into a separate Management database; it is committed once in Core and becomes visible to both applications under their RLS permissions.

## Shared reporting without cashier accounting complexity

The operational POS summary is derived from the canonical `sales`, `sale_payments`, and `sale_lines` records. Stock visibility is derived from `sellable_inventory_balances`. It includes paid/finalized sales, verified paid tender totals, and sold unit quantities. It intentionally excludes profit, margin, Brand payable, settlement, and journal details; those remain in Management.

Management's financial reports remain ledger/journal-derived. For identical date range, outlet, transaction status, and authorization scope, operational sales facts must reconcile to the same Core records in both applications. Financial measures such as profit and margin are management-only and must not be fabricated or approximated in POS.

RLS remains authoritative: a cashier can see only the sales permitted by their account (including their own cashier sales where applicable), while an owner/authorized manager can see the wider organization scope. The applications must never widen access just to make two screens look identical.

## Freshness and recovery

POS listens for Supabase Realtime changes on relevant Core tables when the project publication supports it, and also polls the Core read models every 10 seconds for stock/sales/payment changes and every 60 seconds for catalog/prices. Polling is the fallback, not a second source of truth. The UI displays its last successful synchronization time. If disconnected, the UI must identify the data as last-synced/stale and must not accept checkout or claim a new transaction was committed.

## No silent divergence

- Do not store an independently authoritative stock quantity or sales total in browser storage.
- Local offline data is an uncommitted draft/intent only.
- Reuse the same transaction IDs/idempotency keys for retry after ambiguous responses.
- Never post stock or journals from POS.
- Never repair mismatches by rewriting historical financial records. Use approved reversal/adjustment workflows in Core.
- Any future aggregate/report RPC must enforce the same RLS/permission scope and be tested against the underlying canonical records.

## Current implementation scope

This release adds the cashier-friendly daily operational summary and live/fallback refresh to the standalone POS. It reuses existing Core tables and does not add migrations or duplicate data stores. Supabase staging, RLS behavior under real cashier/owner accounts, realtime publication configuration, and full production build remain acceptance items.
