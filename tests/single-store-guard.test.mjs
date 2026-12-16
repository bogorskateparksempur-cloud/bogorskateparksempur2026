import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSingleStore } from '../src/lib/singleStoreGuard.mjs';

test('accepts exactly one active BCM store', () => {
  const store = { id: 'store-1', name: 'BCM Bogor' };
  assert.equal(resolveSingleStore([store]), store);
});
test('blocks when no active store is accessible', () => {
  assert.throws(() => resolveSingleStore([]), /belum aktif|belum memiliki akses/);
});
test('blocks instead of silently selecting one when multiple stores exist', () => {
  assert.throws(() => resolveSingleStore([{ id: 'a' }, { id: 'b' }]), /hanya boleh terhubung ke satu toko/);
});
test('blocks malformed store identity', () => {
  assert.throws(() => resolveSingleStore([{ id: '' }]), /Identitas toko/);
});
