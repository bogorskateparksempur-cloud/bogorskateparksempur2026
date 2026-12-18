import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const helper = await readFile(new URL('../src/lib/operationalSalesSummary.mjs', import.meta.url), 'utf8');
const readModels = await readFile(new URL('../src/lib/coreReadModels.mjs', import.meta.url), 'utf8');

test('POS reads the same Core sales, sale-line, price and inventory read models', () => {
  for (const model of ["from('sales')", "from('sale_lines')", "from('sellable_inventory_balances')", "from('variant_active_prices')", "from('cashier_sessions')"]) {
    assert.ok(readModels.includes(model), `missing Core model ${model}`);
  }
  assert.match(app, /create_sale_draft_pos|createDraft/);
  assert.match(app, /finalizeSale/);
  assert.match(app, /from '\.\/lib\/coreReadModels\.mjs'/);
});

test('POS operational report is computed by BCM Core and excludes accounting', () => {
  assert.match(readModels, /get_pos_operational_sales_summary/);
  assert.match(readModels, /parseOperationalSalesSummary/);
  // The POS must not re-derive totals from sale_payments: a cashier cannot read the owner's reconciliations, so a
  // client-side recomputation raised false "totals do not match" alarms for reconciled QRIS/transfer sales.
  assert.doesNotMatch(app + readModels + helper, /from\('sale_payments'\)/);
  assert.doesNotMatch(app, /summarizeOperationalSales/);
  assert.doesNotMatch(app + readModels + helper, /accounting_profit_loss|accounting_trial_balance|journal_entries|journal_lines/);
});

test('POS refreshes Core stock and sales and subscribes to Core changes with polling fallback', () => {
  assert.match(app, /setInterval\(\(\)=>\{void loadOutlet\(true\);\},10000\)/);
  assert.match(app, /postgres_changes/);
  assert.match(app, /stock_ledger/);
});
