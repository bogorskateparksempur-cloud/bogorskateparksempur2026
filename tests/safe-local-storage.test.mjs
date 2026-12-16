import test from 'node:test';
import assert from 'node:assert/strict';
import { readLocalStorage, writeLocalStorage, removeLocalStorage } from '../src/lib/safeLocalStorage.mjs';

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    values,
  };
}

test('reads, writes, and removes browser values', () => {
  const storage = memoryStorage();
  writeLocalStorage('attempt', '{"version":1}', storage);
  assert.equal(readLocalStorage('attempt', storage), '{"version":1}');
  removeLocalStorage('attempt', storage);
  assert.equal(readLocalStorage('attempt', storage), null);
});

test('fails closed when browser storage cannot be read', () => {
  const storage = { getItem() { throw new Error('denied'); } };
  assert.throws(() => readLocalStorage('attempt', storage), /Tidak dapat membaca/);
});

test('fails closed when browser storage cannot be written', () => {
  const storage = { setItem() { throw new Error('quota'); } };
  assert.throws(() => writeLocalStorage('attempt', '{}', storage), /Tidak dapat menyimpan/);
});

test('does not silently clear recovery state when removal fails', () => {
  const storage = { removeItem() { throw new Error('denied'); } };
  assert.throws(() => removeLocalStorage('attempt', storage), /mempertahankan status transaksi/);
});
