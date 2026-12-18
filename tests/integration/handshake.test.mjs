// Handshake: the POS must STOP (fail closed) whenever BCM Core is not the backend it was built for, and the contract
// BCM Core advertises must be true. Every "broken Core" below is the REAL get_pos_integration_contract() function with
// one value edited inside a throw-away database, so the POS handshake (src/lib/bcmContract.ts) and CORE's embedded
// cashier adapter (src/lib/posIntegration.ts of the CORE repository) are both exercised against real server output.
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { CORE_REPO, contract, core } from './helpers/core-kit.mjs';
import { importTypeScript } from './helpers/load-ts.mjs';

const { createTestDatabase, seedStore } = core;
const coreAdapter = await importTypeScript(path.join(CORE_REPO, 'src', 'lib', 'posIntegration.ts'));

const FUNCTION_SIGNATURE = 'public.get_pos_integration_contract()';

const occurrences = (text, needle) => text.split(needle).length - 1;
/** Replaces text that must occur exactly once, so a mutation can never silently turn into a no-op. */
const swap = (from, to) => (definition) => {
  assert.equal(occurrences(definition, from), 1, `mutation target must occur exactly once in get_pos_integration_contract(): ${from}`);
  return definition.replace(from, () => to);
};
const all = (...steps) => (definition) => steps.reduce((text, step) => step(text), definition);

const outcome = async (fn) => {
  try {
    const value = await fn();
    return { ok: true, value };
  } catch (error) {
    return { ok: false, name: error?.name, code: error?.code ?? null, message: String(error?.message ?? error), retryable: error?.retryable };
  }
};

// pos / core: what each client must do with the broken contract. `core: 'accepted'` documents a deliberate difference
// between the two clients (the POS needs revision-26 features that CORE's own embedded cashier does not use).
const BROKEN_CORES = [
  {
    name: 'an older Core (schema revision 25)',
    mutate: all(swap(`'schema_revision',26`, `'schema_revision',25`), swap(`'minimum_schema_revision',26`, `'minimum_schema_revision',25`)),
    pos: { code: 'BCM_CONTRACT_MISMATCH', message: /schema revision minimal 26/ },
    core: 'accepted'
  },
  {
    name: 'a different contract version (v2)',
    mutate: swap(`'contract_version',1`, `'contract_version',2`),
    pos: { code: 'BCM_CONTRACT_MISMATCH', message: /bcm\.pos v1/ },
    core: { code: 'BCM_CONTRACT_MISMATCH' }
  },
  {
    name: 'a minimum schema revision above the schema revision',
    mutate: swap(`'minimum_schema_revision',26`, `'minimum_schema_revision',27`),
    pos: { code: 'BCM_CONTRACT_MISMATCH', message: /schema revision minimal 26/ },
    core: { code: 'BCM_CONTRACT_MISMATCH' }
  },
  {
    name: 'a Core that requires a newer client (minimum_client_contract_version 2)',
    mutate: swap(`'minimum_client_contract_version',1`, `'minimum_client_contract_version',2`),
    pos: { code: 'BCM_CONTRACT_MISMATCH', message: /bcm\.pos v1/ },
    core: { code: 'BCM_CONTRACT_MISMATCH' }
  },
  {
    name: 'a changed brand/store split (80/20 instead of 85/15)',
    mutate: all(swap(`'brand_share_percent',85`, `'brand_share_percent',80`), swap(`'store_share_percent',15`, `'store_share_percent',20`)),
    pos: { code: 'BCM_RULE_MISMATCH', message: /Aturan bisnis backend tidak cocok/ },
    core: { code: 'BCM_BUSINESS_RULE_MISMATCH' }
  },
  {
    name: 'a changed store share alone (brand share still 85)',
    mutate: swap(`'store_share_percent',15`, `'store_share_percent',10`),
    pos: { code: 'BCM_RULE_MISMATCH', message: /Aturan bisnis backend tidak cocok/ },
    core: { code: 'BCM_BUSINESS_RULE_MISMATCH' }
  },
  {
    name: 'a Core that allows offline payments',
    mutate: swap(`'offline_payment_allowed',false`, `'offline_payment_allowed',true`),
    pos: { code: 'BCM_RULE_MISMATCH', message: /Aturan bisnis backend tidak cocok/ },
    core: { code: 'BCM_BUSINESS_RULE_MISMATCH' }
  },
  {
    name: 'a Core that allows offline stock mutation',
    mutate: swap(`'offline_stock_mutation_allowed',false`, `'offline_stock_mutation_allowed',true`),
    pos: { code: 'BCM_RULE_MISMATCH', message: /Aturan bisnis backend tidak cocok/ },
    core: { code: 'BCM_BUSINESS_RULE_MISMATCH' }
  },
  {
    name: 'a weakened retry policy (payload mismatch no longer terminal)',
    mutate: swap(`'payload_mismatch_is_terminal',true`, `'payload_mismatch_is_terminal',false`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /retry_policy/ },
    core: { code: 'BCM_INVALID_CONTRACT' }
  },
  {
    name: 'an enum that lost a value (cashier_session_statuses without "closed")',
    mutate: swap(`'cashier_session_statuses',jsonb_build_array('open','closed')`, `'cashier_session_statuses',jsonb_build_array('open')`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /enum:cashier_session_statuses/ },
    core: { code: 'BCM_ENUM_MISMATCH' }
  },
  {
    name: 'a missing required RPC that both clients need (reconcile_unknown_sale_payment)',
    mutate: swap(`'reconcile_unknown_sale_payment'`, `'x_reconcile_unknown_sale_payment'`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /reconcile_unknown_sale_payment/ },
    core: { code: 'BCM_CAPABILITY_MISMATCH' }
  },
  {
    name: 'a missing required RPC that only the POS needs (get_pos_operational_sales_summary)',
    mutate: swap(`'get_pos_operational_sales_summary'`, `'x_get_pos_operational_sales_summary'`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /get_pos_operational_sales_summary/ },
    core: 'accepted'
  },
  {
    name: 'a missing capability that both clients need (atomic_stock_and_journal_finalization)',
    mutate: swap(`'atomic_stock_and_journal_finalization'`, `'x_atomic_stock_and_journal_finalization'`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /atomic_stock_and_journal_finalization/ },
    core: { code: 'BCM_CAPABILITY_MISMATCH' }
  },
  {
    name: 'a missing capability that only the POS needs (operational_sales_summary_rpc)',
    mutate: swap(`'operational_sales_summary_rpc'`, `'x_operational_sales_summary_rpc'`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /operational_sales_summary_rpc/ },
    core: 'accepted'
  },
  {
    name: 'a read model the POS now depends on is not published (variant_active_prices)',
    mutate: swap(`'variant_active_prices',jsonb_build_array(`, `'x_variant_active_prices',jsonb_build_array(`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:variant_active_prices/ },
    core: 'accepted'
  },
  {
    name: 'a column of variant_active_prices is not published (selling_price)',
    mutate: swap(`'variant_active_prices',jsonb_build_array('variant_id','selling_price','effective_from')`, `'variant_active_prices',jsonb_build_array('variant_id','effective_from')`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:variant_active_prices/ },
    core: 'accepted'
  },
  {
    name: 'the brands read model is not published',
    mutate: swap(`'brands',jsonb_build_array(`, `'x_brands',jsonb_build_array(`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:brands/ },
    core: 'accepted'
  },
  {
    name: 'the brand_contracts read model is not published',
    mutate: swap(`'brand_contracts',jsonb_build_array(`, `'x_brand_contracts',jsonb_build_array(`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:brand_contracts/ },
    core: 'accepted'
  },
  {
    name: 'product_prices is not published (the POS no longer reads it; CORE\'s embedded cashier still does)',
    mutate: swap(`'product_prices',jsonb_build_array(`, `'x_product_prices',jsonb_build_array(`),
    pos: 'accepted',
    core: { code: 'BCM_READ_MODEL_MISMATCH' }
  },
  {
    name: 'sales.amount_due is not published',
    mutate: swap(`'payment_state','amount_due','created_at'`, `'payment_state','created_at'`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:sales/ },
    core: { code: 'BCM_READ_MODEL_MISMATCH' }
  },
  {
    name: 'sale_lines.customer_line_amount is not published (the POS verifies the server total against it)',
    mutate: swap(`'discount_amount','customer_line_amount')`, `'discount_amount')`),
    pos: { code: 'BCM_CAPABILITY_MISMATCH', message: /read_model:sale_lines/ },
    core: { code: 'BCM_READ_MODEL_MISMATCH' }
  }
];

describe('POS handshake against the real BCM Core contract', () => {
  let db;
  let store;
  let client;
  let original;

  const posHandshake = () => outcome(() => contract.handshake(client));
  const coreHandshake = () => outcome(() => coreAdapter.getPosIntegrationContract(client));

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    client = db.client(store.users.cashier);
    original = await db.scalar(`select pg_get_functiondef('${FUNCTION_SIGNATURE}'::regprocedure)`);
  });
  after(async () => {
    await db?.dispose();
  });

  test('the real Core passes the POS handshake at schema revision 26, and CORE\'s own cashier adapter too', async () => {
    const posResult = await posHandshake();
    assert.equal(posResult.ok, true, posResult.message);
    const advertised = posResult.value;
    assert.equal(advertised.contract_id, 'bcm.pos');
    assert.equal(advertised.contract_version, 1);
    assert.equal(advertised.schema_revision, 26);
    assert.equal(advertised.minimum_schema_revision, 26);
    assert.match(advertised.server_release, /^\d+\.\d+\.\d+$/);
    assert.ok(advertised.required_rpcs.includes('get_pos_operational_sales_summary'));
    assert.deepEqual(
      [advertised.business_rules.brand_share_percent, advertised.business_rules.store_share_percent, advertised.business_rules.offline_payment_allowed, advertised.business_rules.offline_stock_mutation_allowed],
      [85, 15, false, false]
    );
    const coreResult = await coreHandshake();
    assert.equal(coreResult.ok, true, coreResult.message);
  });

  test('the contract is truthful: every required RPC exists (signed-in users may run it, anonymous users may not)', async () => {
    const { required_rpcs: required } = await contract.handshake(client);
    const rows = await db.sql(
      `select p.proname,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = any($1::text[])
        order by p.proname`,
      [required]
    );
    assert.deepEqual(rows.map((row) => row.proname), [...required].sort(), 'each advertised RPC exists exactly once (no overloads)');
    for (const row of rows) {
      assert.equal(row.authenticated_can, true, `${row.proname} must be executable by signed-in users`);
      assert.equal(row.anon_can, false, `${row.proname} must not be executable anonymously`);
    }
  });

  test('the contract is truthful: every advertised read-model column exists and a cashier can read it', async () => {
    const { read_models: models } = await contract.handshake(client);
    for (const [model, columns] of Object.entries(models)) {
      const present = new Set((await db.sql(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [model])).map((row) => row.column_name));
      assert.ok(present.size > 0, `${model} is advertised but does not exist`);
      assert.deepEqual(columns.filter((column) => !present.has(column)), [], `${model} advertises columns that do not exist`);
      const read = await client.from(model).select(columns.join(',')).limit(1);
      assert.equal(read.error, null, `a cashier cannot read ${model}: ${read.error?.message}`);
    }
  });

  for (const broken of BROKEN_CORES) {
    test(`fails closed on ${broken.name}`, async () => {
      const mutated = broken.mutate(original);
      assert.notEqual(mutated, original, 'the mutation must change the contract function');
      await db.sql(mutated);
      try {
        const live = await db.as(store.users.cashier).rpc('get_pos_integration_contract');
        assert.ok(live, 'the broken Core still answers the contract call');

        const posResult = await posHandshake();
        if (broken.pos === 'accepted') {
          assert.equal(posResult.ok, true, `POS should accept this contract but said: ${posResult.message}`);
        } else {
          assert.equal(posResult.ok, false, 'the POS must refuse to start');
          assert.equal(posResult.name, 'CoreError');
          assert.equal(posResult.code, broken.pos.code);
          assert.match(posResult.message, broken.pos.message);
          assert.equal(posResult.retryable, false, 'a contract mismatch is permanent: retrying cannot fix it');
        }

        const coreResult = await coreHandshake();
        if (broken.core === 'accepted') {
          assert.equal(coreResult.ok, true, `CORE's embedded adapter should accept this contract but said: ${coreResult.message}`);
        } else {
          assert.equal(coreResult.ok, false, 'CORE\'s embedded adapter must refuse too');
          assert.equal(coreResult.code, broken.core.code);
        }
      } finally {
        await db.sql(original);
      }
    });
  }

  test('every mutation above is distinct and the contract function was restored after each of them', async () => {
    assert.equal(new Set(BROKEN_CORES.map((broken) => broken.name)).size, BROKEN_CORES.length);
    assert.equal(await db.scalar(`select pg_get_functiondef('${FUNCTION_SIGNATURE}'::regprocedure)`), original);
    const result = await posHandshake();
    assert.equal(result.ok, true, result.message);
  });

  test('a user who is not a sales operator is refused (42501) and the POS reports a permanent error', async () => {
    const result = await outcome(() => contract.handshake(db.client(store.users.staff)));
    assert.equal(result.ok, false);
    assert.equal(result.name, 'CoreError');
    assert.equal(result.code, '42501');
    assert.equal(result.retryable, false);
  });

  test('an anonymous visitor is refused too', async () => {
    const result = await outcome(() => contract.handshake(db.client(null)));
    assert.equal(result.ok, false);
    assert.equal(result.code, '42501');
  });

  test('a transport failure is reported as retryable, never as a contract mismatch', async () => {
    const offline = { rpc: async () => ({ data: null, error: { message: 'TypeError: fetch failed', code: undefined } }) };
    const result = await outcome(() => contract.handshake(offline));
    assert.equal(result.ok, false);
    assert.equal(result.retryable, true);
    assert.notEqual(result.code, 'BCM_CONTRACT_MISMATCH');
  });
});
