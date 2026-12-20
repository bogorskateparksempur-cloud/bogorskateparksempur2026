import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// BCM CORE and BCM POS share one Supabase Auth project. Signing a cashier out of a terminal must end only that
// terminal's session; the default (global) scope would also revoke the same user's session in the other application.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('terminal sign-out uses the local scope and never the global default', () => {
  assert.match(app, /supabase\.auth\.signOut\(\{\s*scope:\s*'local'\s*\}\)/);
  assert.doesNotMatch(app, /supabase\.auth\.signOut\(\s*\)/);
});

test('a failed sign-out is shown to the cashier and the session is not dropped silently', () => {
  assert.match(app, /const\s*\{\s*error:\s*signOutError\s*\}\s*=\s*await supabase\.auth\.signOut/);
  assert.match(app, /if\s*\(signOutError\)\s*\{\s*setError\(`Keluar gagal:/);
  // the user state is cleared only after the error check
  assert.ok(app.indexOf('if(signOutError)') < app.indexOf('setUser(null);}', app.indexOf('if(signOutError)')));
});

test('sign-out is still refused while a BCM transaction is pending (idempotency identity must survive)', () => {
  const start = app.indexOf('async function signOut()');
  const body = app.slice(start, app.indexOf('setUser(null);}', start));
  assert.ok(body.indexOf('hasPendingAttempt') > -1);
  assert.ok(body.indexOf('hasPendingAttempt') < body.indexOf("signOut({scope:'local'})"));
});
