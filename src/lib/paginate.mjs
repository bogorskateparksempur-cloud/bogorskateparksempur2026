/**
 * Complete, verifiable reads of PostgREST lists.
 *
 * A PostgREST response never holds more than the project's `max-rows` setting (Supabase default: 1000) -- silently,
 * even when the client asks for more rows or sends no limit. Two habits are therefore unsafe:
 *   - an unpaginated read quietly loses every row past the cap, and
 *   - "a page shorter than the page size must be the last page" stops early as soon as max-rows < page size.
 *
 * `fetchAllRows` trusts only the exact row count the server reports for the same filter (`{ count: 'exact' }`) and
 * fails loudly instead of ever returning a list that might be incomplete. Pages advance by the number of rows actually
 * received, so any max-rows value works.
 *
 * `buildQuery()` must return a FRESH supabase-js builder each call that already has
 *   .select(columns, { count: 'exact' }) and a STABLE, UNIQUE order (e.g. .order('id')).
 * Without a unique order, rows can repeat or vanish between pages.
 */
export class IncompleteReadError extends Error {
  constructor(message, { retryable = false } = {}) {
    super(message);
    this.name = 'IncompleteReadError';
    this.retryable = retryable;
  }
}

async function readOnce(buildQuery, { pageSize, label, maxPages, keyOf }) {
  const rows = [];
  for (let pagesRead = 0; ; pagesRead += 1) {
    if (pagesRead >= maxPages) {
      throw new IncompleteReadError(`${label}: lebih dari ${maxPages} halaman; pembacaan dihentikan agar tidak berputar tanpa akhir.`);
    }
    const offset = rows.length;
    const { data, error, count } = await buildQuery().range(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new IncompleteReadError(`${label}: server tidak mengirim jumlah baris total, sehingga daftar tidak dapat dipastikan lengkap.`);
    }
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (rows.length === count) break;
    if (rows.length > count) {
      throw new IncompleteReadError(`${label}: data berubah saat dibaca (diterima ${rows.length} baris, server melaporkan ${count}).`, { retryable: true });
    }
    if (batch.length === 0) {
      throw new IncompleteReadError(`${label}: halaman kosong pada baris ${offset}, padahal server melaporkan ${count} baris.`, { retryable: true });
    }
  }
  if (keyOf) {
    const seen = new Set();
    for (const row of rows) {
      const key = keyOf(row);
      if (seen.has(key)) {
        throw new IncompleteReadError(`${label}: baris ganda (${String(key)}); data berubah saat dibaca atau urutan tidak unik.`, { retryable: true });
      }
      seen.add(key);
    }
  }
  return rows;
}

export async function fetchAllRows(buildQuery, { pageSize = 500, label = 'data', attempts = 2, maxPages = 2000, keyOf = null } = {}) {
  if (typeof buildQuery !== 'function') throw new TypeError('fetchAllRows needs a function that returns a fresh query builder');
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('pageSize must be a positive integer');
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await readOnce(buildQuery, { pageSize, label, maxPages, keyOf });
    } catch (error) {
      // Only an inconsistent read caused by concurrent changes is worth re-reading; everything else is final.
      if (!(error instanceof IncompleteReadError) || !error.retryable) throw error;
      lastError = error;
    }
  }
  throw lastError;
}
