import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { once } from 'node:events';

async function freePort() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('printer bridge runtime enforces auth, origin policy, and printer target restrictions', async t => {
  const port = await freePort();
  const token = 'test-only-bcm-printer-bridge-token';
  const child = spawn(process.execPath, ['printer-bridge/server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, BCM_PRINTER_BRIDGE_PORT: String(port), BCM_PRINTER_BRIDGE_TOKEN: token },
    stdio: 'ignore'
  });
  t.after(() => child.kill('SIGTERM'));

  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (child.exitCode !== null) throw new Error(`Bridge exited early with ${child.exitCode}`);
    try {
      const response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(ready, true, 'bridge should start and answer health check');

  const noToken = await fetch(`${base}/health`);
  assert.equal(noToken.status, 401);

  const badOrigin = await fetch(`${base}/health`, {
    headers: { Authorization: `Bearer ${token}`, Origin: 'https://untrusted.example' }
  });
  assert.equal(badOrigin.status, 403);

  const preflight = await fetch(`${base}/print`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type',
      'Access-Control-Request-Private-Network': 'true'
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true');

  const publicTarget = await fetch(`${base}/print`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ printerIp: '8.8.8.8', port: 9100, receipt: { lines: [] } })
  });
  assert.equal(publicTarget.status, 400);
  assert.match((await publicTarget.json()).error, /IPv4 privat/);

  const wrongPort = await fetch(`${base}/print`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ printerIp: '192.168.1.50', port: 9101, receipt: { lines: [] } })
  });
  assert.equal(wrongPort.status, 400);
  assert.match((await wrongPort.json()).error, /port raw ESC\/POS/);
});


test('printer bridge rejects invalid receipt amounts and malformed line items', async t => {
  const port = await freePort();
  const token = 'test-only-bcm-printer-bridge-token';
  const child = spawn(process.execPath, ['printer-bridge/server.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, BCM_PRINTER_BRIDGE_PORT: String(port), BCM_PRINTER_BRIDGE_TOKEN: token },
    stdio: 'ignore'
  });
  t.after(() => child.kill('SIGTERM'));
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${base}/health`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 200) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.equal(ready, true);
  const invalidAmount = await fetch(`${base}/print`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ printerIp: '192.168.1.50', port: 9100,
      receipt: { total: -1, cashReceived: 0, change: 0, lines: [{ quantity: 1, unitPrice: 1, lineTotal: 1 }] } })
  });
  assert.equal(invalidAmount.status, 400);
  assert.match((await invalidAmount.json()).error, /total/);
  const invalidLine = await fetch(`${base}/print`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ printerIp: '192.168.1.50', port: 9100,
      receipt: { total: 1, cashReceived: 1, change: 0, lines: [{ quantity: 0, unitPrice: 1, lineTotal: 1 }] } })
  });
  assert.equal(invalidLine.status, 400);
  assert.match((await invalidLine.json()).error, /Rincian barang/);
});
