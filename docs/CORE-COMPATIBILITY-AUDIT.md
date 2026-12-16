# BCM POS ↔ BCM Core compatibility audit

## Current source baseline

- POS source: v0.18.1.
- Core source: v0.7.22, migration 027 included.
- Contract: `bcm.pos` v1.
- Required schema revision: 25.
- Required business allocation: Brand 85%, BCM Store 15%.
- Offline payment and offline stock mutation: prohibited.

## Product and access boundary

POS is a cashier application for internal BCM staff. Management is the internal administration, inventory, accounting, settlement and reporting application. Individual Brand owners are not application users and have no login or access. `brand_owners` is internal Brand contact/master data; `user_profiles.role='owner'` is the authorized internal BCM organization role.

## Read models used by standalone POS

`outlets`, `brands`, `brand_contracts`, `products`, `product_variants`, `product_prices`, `sellable_inventory_balances`, `cashier_sessions`, `sales`, `sale_lines`, `sale_payments`, and `sale_receipt_print_events`.

The client filters catalog products to active products whose Brand has an active contract on the Asia/Jakarta business date. Effective prices and sellable balances are read from Core. The client cart total is display-only; Core draft/finalization RPCs remain authoritative.

## Canonical writes

- `open_cashier_session`
- `close_cashier_session`
- `create_sale_draft_pos`
- `record_sale_payment`
- `finalize_paid_sale`
- `reconcile_unknown_sale_payment`
- `record_sale_receipt_print`

The POS does not directly write sales, sale lines, payment ledgers, stock ledger, journals, settlement, or allocation tables.

## Payment and recovery semantics

- Cash payment is recorded through the Core RPC and finalized by `finalize_paid_sale`.
- Non-cash payment is submitted as `unknown`; a cashier-uploaded screenshot or client callback does not make it verified paid.
- Offline mode disables checkout. The standalone app keeps one unresolved attempt in guarded browser local storage; it is not a multi-item offline sales queue.
- The Core embedded cashier workspace has a separate IndexedDB draft-intent queue. It is not automatically shared with standalone POS because browser storage is origin-scoped.

## Single-store invariant

Migration 026 preflights duplicate active outlets and adds a unique partial index per organization. Migration 027 adds authenticated cashier upload/read access for payment evidence only on the cashier's own sale and organization, while preserving no payment-verification or journal authority. The handshake still requires schema revision 25; migration 027 does not change the POS contract. Staging replay remains outstanding.

## Data consistency and freshness

The POS operational summary is derived from canonical Core `sales`, `sale_payments`, and `sale_lines`; stock visibility is derived from `sellable_inventory_balances`. Realtime is an acceleration path and polling is the fallback. The UI shows last successful sync and stale/offline status. This behavior has source tests but has not been verified against a live Supabase project/publication.

## Scope limitation

This audit compares the supplied source packages only. It does not inspect live GitHub, Netlify, Supabase migration ledger, live RLS, or hardware. Brand-owner portal authorization is not an implementation gap because Brand owners are not intended users.
