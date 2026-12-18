import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ci = read('.github/workflows/ci.yml');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));

test('the lockfile is committed in step with package.json, so `npm ci` installs exactly what was tested', () => {
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  for (const [name, range] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.equal(lock.packages[`node_modules/${name}`]?.version, range, `${name} is pinned to ${range} in package.json and must resolve to exactly that version in the lockfile`);
  }
  assert.ok(Object.values(lock.packages).every((entry) => !entry.resolved || entry.resolved.startsWith('https://registry.npmjs.org/')), 'every package resolves from the public npm registry');
  assert.match(ci, /npm ci --no-audit --no-fund/);
  assert.doesNotMatch(ci, /npm install --no-audit --no-fund\s*\n\s*- name: Run POS source tests/);
});

test('CI runs the POS <-> Core integration suite on PostgreSQL 17 against a checkout of BCM Core', () => {
  assert.match(ci, /^\s{2}integration:/m);
  assert.match(ci, /image: postgres:17/);
  assert.match(ci, /BCM_TEST_DATABASE_URL: postgres:\/\/postgres:postgres@127\.0\.0\.1:5432\/postgres/);
  assert.match(ci, /BCM_CORE_REPO_PATH: \$\{\{ github\.workspace \}\}\/bogorskatepark-sempur/);
  assert.match(ci, /repository: bogorskateparksempur-cloud\/bogorskatepark-sempur/);
  assert.match(ci, /ref: \$\{\{ vars\.BCM_CORE_REF \|\| 'main' \}\}/);
  assert.match(ci, /run: npm run test:integration/);
  assert.doesNotMatch(ci, /SERVICE_ROLE|service_role/i, 'CI never needs a service-role key');
});

test('the integration runner refuses to start without an explicit disposable database', () => {
  const env = { ...process.env };
  delete env.BCM_TEST_DATABASE_URL;
  const result = spawnSync(process.execPath, ['scripts/run-integration-tests.mjs'], { cwd: new URL('..', import.meta.url), env, encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /BCM_TEST_DATABASE_URL/);
});

test('every integration test file is picked up by the runner and none is a skipped placeholder', () => {
  const runner = read('scripts/run-integration-tests.mjs');
  assert.match(runner, /\.test\.mjs/);
  for (const name of ['server-authority', 'catalog-reads', 'daily-summary', 'handshake', 'end-to-end']) {
    const source = read(`tests/integration/${name}.test.mjs`);
    assert.doesNotMatch(source, /\b(test|it|describe)\.(skip|todo|only)\b/, `${name} has no skipped, todo or exclusive tests`);
    assert.match(source, /createTestDatabase/, `${name} runs against a real database`);
  }
});
