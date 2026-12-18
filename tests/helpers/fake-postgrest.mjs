// A tiny in-memory stand-in for the supabase-js / PostgREST read API, used by the unit tests (no database needed).
// It reproduces the two behaviours that matter for correctness of list reads:
//   * max-rows: a response never holds more than `maxRows` rows, silently, whatever range/limit the client asked for;
//   * count: select(cols, { count: 'exact' }) reports the TOTAL matching rows (null when not requested), and a range
//     that starts beyond the total is refused (416 / PGRST103).
// The database-backed integration tests (tests/integration) cover the same ground against the real schema.
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function createFakeClient(tables, { maxRows = 1000, rpcs = {}, onQuery = null } = {}) {
  const calls = [];
  class Query {
    constructor(table) {
      this.table = table;
      this.columns = null;
      this.countMode = null;
      this.filters = [];
      this.orders = [];
      this.offset = 0;
      this.limitRows = null;
      this.mode = 'many';
    }
    select(columns = '*', { count } = {}) {
      if (count !== undefined && count !== 'exact') throw new Error(`fake: unsupported count mode ${count}`);
      this.columns = columns === '*' ? null : columns.split(',').map((c) => c.trim());
      this.countMode = count ?? null;
      return this;
    }
    eq(column, value) { this.filters.push((row) => row[column] === value); this.calls().push(['eq', column, value]); return this; }
    in(column, values) { this.filters.push((row) => values.includes(row[column])); this.calls().push(['in', column, values]); return this; }
    order(column, { ascending = true } = {}) { this.orders.push({ column, ascending }); this.calls().push(['order', column, ascending]); return this; }
    range(from, to) { this.offset = from; this.limitRows = to - from + 1; return this; }
    limit(count) { this.limitRows = count; this.calls().push(['limit', count]); return this; }
    single() { this.mode = 'single'; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }
    calls() { return (this.log ??= []); }
    then(resolve, reject) { return this.run().then(resolve, reject); }
    async run() {
      const source = typeof tables[this.table] === 'function' ? tables[this.table]() : tables[this.table];
      if (!source) return { data: null, count: null, error: Object.assign(new Error(`fake: relation "${this.table}" does not exist`), { code: '42P01' }) };
      if (onQuery) await onQuery({ table: this.table, offset: this.offset, query: this });
      let rows = source.filter((row) => this.filters.every((fn) => fn(row)));
      const total = rows.length;
      if (this.orders.length) {
        rows = [...rows].sort((a, b) => {
          for (const { column, ascending } of this.orders) {
            const c = compare(a[column], b[column]);
            if (c) return ascending ? c : -c;
          }
          return 0;
        });
      }
      calls.push({ table: this.table, columns: this.columns, filters: this.log ?? [], offset: this.offset, limit: this.limitRows, count: this.countMode });
      const count = this.countMode === 'exact' ? total : null;
      if (count !== null && this.offset > count) {
        return { data: null, count: null, error: Object.assign(new Error('Requested range not satisfiable'), { code: 'PGRST103' }) };
      }
      const limit = Math.min(this.limitRows ?? Number.POSITIVE_INFINITY, maxRows);
      let page = rows.slice(this.offset, this.offset + limit);
      if (this.columns) page = page.map((row) => Object.fromEntries(this.columns.map((c) => [c, row[c]])));
      if (this.mode === 'many') return { data: page, count, error: null };
      if (this.mode === 'maybe' && page.length === 0) return { data: null, count, error: null };
      if (page.length !== 1) return { data: null, count: null, error: Object.assign(new Error('JSON object requested, multiple (or no) rows returned'), { code: 'PGRST116' }) };
      return { data: page[0], count, error: null };
    }
  }
  return {
    calls,
    from: (table) => new Query(table),
    async rpc(name, args = {}) {
      calls.push({ rpc: name, args });
      const fn = rpcs[name];
      if (!fn) return { data: null, error: Object.assign(new Error(`fake: function ${name} does not exist`), { code: 'PGRST202' }) };
      try { return { data: await fn(args), error: null }; } catch (error) { return { data: null, error }; }
    },
  };
}
