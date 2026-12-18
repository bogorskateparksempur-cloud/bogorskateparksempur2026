// Bridge to the BCM CORE repository's integration kit. CORE owns the schema, the RLS policies and the RPCs; these
// tests replay CORE's real migrations into a throw-away database and run the REAL POS modules against it.
//
//   BCM_CORE_REPO_PATH   checkout of the CORE repository (default: ../bogorskatepark-sempur next to this repo);
//                        `npm install` must have been run there (it provides `pg`).
//   BCM_TEST_DATABASE_URL  a disposable PostgreSQL server (see scripts/run-integration-tests.mjs).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { importTypeScript } from './load-ts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const POS_ROOT = path.resolve(here, '..', '..', '..');

export function resolveCoreRepo(env = process.env) {
  const candidates = [env.BCM_CORE_REPO_PATH, path.resolve(POS_ROOT, '..', 'bogorskatepark-sempur'), path.resolve(POS_ROOT, '..', 'bcm-core')].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'tests', 'integration', 'helpers', 'index.mjs'))) return candidate;
  }
  throw new Error('BCM CORE repository not found. Set BCM_CORE_REPO_PATH to a checkout of bogorskatepark-sempur (with `npm install` done).');
}

export const CORE_REPO = resolveCoreRepo();
export const core = await import(pathToFileURL(path.join(CORE_REPO, 'tests', 'integration', 'helpers', 'index.mjs')).href);
/** The real POS contract module (src/lib/bcmContract.ts): handshake, createDraft, recordPayment, finalizeSale, rpc. */
export const contract = await importTypeScript(path.join(POS_ROOT, 'src', 'lib', 'bcmContract.ts'));
export const api = { createDraft: contract.createDraft, recordPayment: contract.recordPayment, finalizeSale: contract.finalizeSale };
