import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('POS has an independent Netlify SPA deployment configuration', () => {
  assert.equal(existsSync(new URL('../netlify.toml', import.meta.url)), true);
  const config = read('../netlify.toml');
  assert.match(config, /command = "npm run build"/);
  assert.match(config, /publish = "dist"/);
  assert.match(config, /NODE_VERSION = "22\.16\.0"/);
  assert.match(config, /to = "\/index\.html"/);
});

test('POS deploy guide keeps Core and printer bridge deployment separate', () => {
  const guide = read('../docs/DEPLOYMENT_GITHUB_SUPABASE_NETLIFY.md');
  assert.match(guide, /separately built and separately deployed/);
  assert.match(guide, /not part of the static Netlify deployment/);
  assert.match(guide, /VITE_SUPABASE_ANON_KEY/);
  assert.match(guide, /migration 027/);
});
