import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAllRows, IncompleteReadError } from '../src/lib/paginate.mjs';
import { createFakeClient } from './helpers/fake-postgrest.mjs';

const makeRows = (n) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1).padStart(6, '0'), n: i + 1 }));
const read = (client, options = {}) => fetchAllRows(() => client.from('items').select('id,n', { count: 'exact' }).order('id'), { keyOf: (r) => r.id, ...options });

test('reads every row when the list is larger than the API max-rows', async () => {
  const client = createFakeClient({ items: makeRows(2350) }, { maxRows: 1000 });
  const rows = await read(client);
  assert.equal(rows.length, 2350);
  assert.equal(rows[0].id, '000001');
  assert.equal(rows.at(-1).id, '002350');
  assert.equal(new Set(rows.map((r) => r.id)).size, 2350, 'no duplicates and no gaps');
});

test('still complete when the server caps responses BELOW the page size (pages advance by rows received)', async () => {
  const client = createFakeClient({ items: makeRows(530) }, { maxRows: 100 });
  const rows = await read(client, { pageSize: 500 });
  assert.equal(rows.length, 530);
});

test('regression anchor: the legacy "short page means last page" loop loses rows when max-rows < page size', async () => {
  const client = createFakeClient({ items: makeRows(530) }, { maxRows: 100 });
  async function legacyFetchAllRows(query, pageSize = 500) {
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await query.range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if ((data || []).length < pageSize) break;
    }
    return rows;
  }
  const legacy = await legacyFetchAllRows(client.from('items').select('id,n').order('id'));
  assert.equal(legacy.length, 100, 'the legacy loop silently returns 100 of 530 rows');
  assert.equal((await read(client, { pageSize: 500 })).length, 530, 'the count-based reader returns all of them');
});

test('an empty list is one request and an empty array', async () => {
  const client = createFakeClient({ items: [] });
  assert.deepEqual(await read(client), []);
  assert.equal(client.calls.length, 1);
});

test('refuses to guess when the server does not report an exact count', async () => {
  const client = createFakeClient({ items: makeRows(10) });
  await assert.rejects(
    fetchAllRows(() => client.from('items').select('id,n').order('id')),
    (error) => error instanceof IncompleteReadError && error.retryable === false && /jumlah baris total/.test(error.message),
  );
  assert.equal(client.calls.length, 1, 'a missing count is final, not retried');
});

test('propagates a database error instead of returning a partial list', async () => {
  const client = createFakeClient({});
  await assert.rejects(read(client), (error) => error.code === '42P01');
});

test('rows inserted between pages are detected (duplicates) and the whole read is repeated once', async () => {
  const rows = makeRows(1200);
  let inserted = false;
  const client = createFakeClient({ items: () => rows }, {
    maxRows: 1000,
    onQuery: ({ offset }) => {
      // Page 1 was answered from the original 1200 rows. Before page 2 is answered, three rows are inserted at the
      // front, so every later page is shifted by three and repeats rows the reader already holds.
      if (offset === 500 && !inserted) {
        inserted = true;
        rows.unshift({ id: '0000-a', n: 0 }, { id: '0000-b', n: 0 }, { id: '0000-c', n: 0 });
      }
    },
  });
  const result = await read(client, { pageSize: 500 });
  assert.equal(inserted, true);
  assert.equal(result.length, 1203, 'the successful read holds exactly what the server holds once it settled');
  assert.equal(new Set(result.map((r) => r.id)).size, 1203, 'and contains no duplicates');
  assert.equal(client.calls.length, 6, 'attempt 1 (3 pages, inconsistent) + attempt 2 (3 pages, clean)');
});

test('without keyOf an inconsistent read cannot be detected - every list in the POS passes keyOf', async () => {
  const rows = makeRows(1200);
  let inserted = false;
  const client = createFakeClient({ items: () => rows }, {
    maxRows: 1000,
    onQuery: ({ offset }) => {
      if (offset === 500 && !inserted) { inserted = true; rows.unshift({ id: '0000-a', n: 0 }); }
    },
  });
  const result = await fetchAllRows(() => client.from('items').select('id,n', { count: 'exact' }).order('id'), { pageSize: 500, keyOf: null });
  assert.notEqual(new Set(result.map((r) => r.id)).size, result.length, 'duplicates slip through when no key is given');
  const source = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../src/lib/coreReadModels.mjs', import.meta.url), 'utf8'));
  const calls = source.match(/fetchAllRows\(/g).length;
  const keyed = source.match(/keyOf:/g).length;
  assert.equal(keyed, calls, 'every fetchAllRows call in coreReadModels passes keyOf');
});

test('a list that keeps changing under the reader fails loudly after the allowed attempts', async () => {
  const rows = makeRows(1200);
  let counter = 0;
  const client = createFakeClient({ items: () => rows }, {
    maxRows: 1000,
    onQuery: ({ offset }) => {
      if (offset > 0) { counter += 1; rows.unshift({ id: `0000-${counter}`, n: 0 }); }
    },
  });
  await assert.rejects(read(client, { pageSize: 500, attempts: 2 }), (error) => error instanceof IncompleteReadError && error.retryable === true);
});

test('stops instead of looping forever when pages never end', async () => {
  const endless = { range: async () => ({ data: [{ id: 'x' }], count: 1_000_000, error: null }) };
  await assert.rejects(fetchAllRows(() => endless, { maxPages: 5, pageSize: 1 }), /lebih dari 5 halaman/);
});

test('validates its own arguments', async () => {
  await assert.rejects(fetchAllRows(null), TypeError);
  await assert.rejects(fetchAllRows(() => ({}), { pageSize: 0 }), RangeError);
});
