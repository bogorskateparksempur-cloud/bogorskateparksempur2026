import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const helper = await readFile(new URL('../src/lib/operationalSalesSummary.mjs', import.meta.url), 'utf8');

test('POS reads the same Core sales, payment, sale-line and inventory read models', () => {
  for (const model of ["from('sales')", "from('sale_payments')", "from('sale_lines')", "from('sellable_inventory_balances')"]) {
    assert.ok(app.includes(model), `missing Core model ${model}`);
  }
  assert.match(app, /create_sale_draft_pos|createDraft/);
  assert.match(app, /finalizeSale/);
});

test('POS operational report excludes accounting and counts only finalized paid facts', () => {
  assert.match(helper, /sale\.status === 'paid' && sale\.payment_state === 'paid'/);
  assert.match(helper, /payment\.status !== 'paid'/);
  assert.doesNotMatch(app, /accounting_profit_loss|accounting_trial_balance|journal_entries/);
});

test('POS refreshes Core stock and sales and subscribes to Core changes with polling fallback', () => {
  assert.match(app, /setInterval\(\(\)=>\{void loadOutlet\(true\);\},10000\)/);
  assert.match(app, /postgres_changes/);
  assert.match(app, /stock_ledger/);
});
