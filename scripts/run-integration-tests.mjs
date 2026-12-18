#!/usr/bin/env node
// Runs tests/integration against a DISPOSABLE PostgreSQL server using the BCM CORE repository's schema and test kit.
//   BCM_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres \
//   BCM_CORE_REPO_PATH=../bogorskatepark-sempur npm run test:integration
// The kit refuses to run against anything that looks like a real Supabase project (see CORE's assertDisposableServer).
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.BCM_TEST_DATABASE_URL) {
  console.error('Set BCM_TEST_DATABASE_URL to a disposable PostgreSQL server (e.g. postgres://postgres:postgres@127.0.0.1:5432/postgres).');
  process.exit(2);
}
const dir = path.join(root, 'tests', 'integration');
const files = readdirSync(dir).filter((name) => name.endsWith('.test.mjs')).sort().map((name) => path.join('tests', 'integration', name));
if (!files.length) {
  console.error('No integration tests found.');
  process.exit(2);
}
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files], { cwd: root, stdio: 'inherit', env: process.env });
process.exit(result.status ?? 1);
