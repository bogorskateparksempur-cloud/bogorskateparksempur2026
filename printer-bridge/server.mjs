import http from 'node:http';
import net from 'node:net';
import { isIP } from 'node:net';

const HOST = '127.0.0.1';
const PORT = Number(process.env.BCM_PRINTER_BRIDGE_PORT || 18181);
const TOKEN = process.env.BCM_PRINTER_BRIDGE_TOKEN || '';
const MAX_BODY = 64 * 1024;
const MAX_RECEIPT_LINES = 100;

function allowedOrigin(origin = '') {
  if (!origin) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  const allowed = (process.env.BCM_PRINTER_ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  return allowed.includes(origin);
}
function privateIPv4(ip) {
  if (isIP(ip) !== 4) return false;
  const p = ip.split('.').map(Number);
  return p[0] === 10 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168);
}
function clean(value, max = 100) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7E]/g, '?').slice(0, max);
}
function rupiah(value) {
  return 'Rp' + Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID');
}
function makeReceipt(r) {
  const width = r.paper === '58' ? 32 : 48;
  const lines = [];
  const rule = '-'.repeat(width);
  const center = s => {
    s = clean(s, width);
    const left = Math.max(0, Math.floor((width - s.length) / 2));
    return ' '.repeat(left) + s;
  };
  const pair = (a, b) => {
    a = clean(a, width);
    b = clean(b, width);
    const gap = Math.max(1, width - a.length - b.length);
    lines.push(a + ' '.repeat(gap) + b);
  };
  lines.push(center('BOGOR COLLECTIVE MARKET'));
  lines.push(center(clean(r.outletName, width)));
  lines.push(center('BUKTI PEMBELIAN'));
  lines.push(rule);
  lines.push('No: ' + clean(r.transactionNumber, width - 4));
  lines.push('Waktu: ' + clean(r.createdAt, width - 7));
  lines.push('Kasir: ' + clean(r.cashier, width - 7));
  lines.push(rule);
  for (const item of (Array.isArray(r.lines) ? r.lines : []).slice(0, 100)) {
    lines.push(clean(item.name, width));
    if (item.brand || item.variant) lines.push(clean(`${item.brand || ''} ${item.variant || ''}`, width));
    pair(`${Number(item.quantity) || 0} x ${rupiah(item.unitPrice)}`, rupiah(item.lineTotal));
  }
  lines.push(rule);
  pair('TOTAL', rupiah(r.total));
  pair('PEMBAYARAN ' + clean(r.tender, 12), rupiah(r.cashReceived));
  pair('KEMBALIAN', rupiah(r.change));
  lines.push(rule);
  lines.push(center('Terima kasih'));
  lines.push(center('Simpan struk ini'));
  return lines.join('\n') + '\n\n\n';
}
function escpos(text, paper) {
  const init = Buffer.from([0x1b, 0x40]);
  const alignLeft = Buffer.from([0x1b, 0x61, 0x00]);
  const cut = Buffer.from([0x1d, 0x56, 0x00]);
  const encoded = Buffer.from(text, 'ascii');
  // Initialize, left alignment, receipt body, feed and full cut.
  return Buffer.concat([init, alignLeft, encoded, Buffer.from([0x1b, 0x64, 0x04]), cut]);
}
function sendRaw(ip, port, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: ip, port });
    socket.setTimeout(5000);
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      err ? reject(err) : resolve();
    };
    socket.once('connect', () => socket.end(payload, () => finish()));
    socket.once('timeout', () => finish(new Error('Koneksi printer timeout.')));
    socket.once('error', err => finish(new Error(`Tidak dapat mengirim ke printer: ${err.message}`)));
  });
}
function send(res, status, data, origin) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': origin || 'null',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Private-Network': 'true'
  });
  res.end(JSON.stringify(data));
}
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (!allowedOrigin(origin)) return send(res, 403, { ok: false, error: 'Origin aplikasi tidak diizinkan.' }, origin);
  // CORS preflight must be answered before bearer-token validation.
  if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
  if (!TOKEN) return send(res, 503, { ok: false, error: 'BCM_PRINTER_BRIDGE_TOKEN belum diatur. Jalankan setup terlebih dahulu.' }, origin);
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { ok: false, error: 'Token bridge tidak valid.' }, origin);
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, service: 'BCM POS Printer Bridge', version: '0.1.0', capabilities: ['lan-raw-escpos-tcp-9100'] }, origin);
  }
  if (req.method !== 'POST' || url.pathname !== '/print') {
    return send(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' }, origin);
  }
  let raw = '';
  try {
    let receivedBytes = 0;
    for await (const chunk of req) {
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_BODY) throw new Error('Data struk terlalu besar.');
      raw += chunk.toString('utf8');
    }
    if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json'))
      throw new Error('Content-Type harus application/json.');
    const body = JSON.parse(raw || '{}');
    const ip = String(body.printerIp || '');
    const port = Number(body.port || 9100);
    if (!privateIPv4(ip)) throw new Error('IP printer harus IPv4 privat LAN (10.x, 172.16-31.x, atau 192.168.x).');
    if (port !== 9100) throw new Error('Untuk keamanan, port raw ESC/POS dibatasi ke 9100.');
    const receipt = body.receipt;
    if (!receipt || typeof receipt !== 'object' || !Array.isArray(receipt.lines) ||
        receipt.lines.length < 1 || receipt.lines.length > MAX_RECEIPT_LINES)
      throw new Error('Data struk tidak valid: rincian barang harus 1–100 baris.');
    for (const key of ['total', 'cashReceived', 'change']) {
      if (!Number.isFinite(Number(receipt[key])) || Number(receipt[key]) < 0)
        throw new Error(`Nilai ${key} pada struk tidak valid.`);
    }
    for (const line of receipt.lines) {
      if (!line || !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0 ||
          !Number.isFinite(Number(line.unitPrice)) || Number(line.unitPrice) < 0 ||
          !Number.isFinite(Number(line.lineTotal)) || Number(line.lineTotal) < 0)
        throw new Error('Rincian barang pada struk tidak valid.');
    }
    const text = makeReceipt({ ...receipt, paper: body.paper === '58' ? '58' : '80' });
    await sendRaw(ip, port, escpos(text, body.paper));
    return send(res, 200, { ok: true, message: 'Data struk berhasil dikirim ke printer LAN.', printerIp: ip, port }, origin);
  } catch (err) {
    return send(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Gagal mencetak struk.' }, origin);
  }
});
server.listen(PORT, HOST, () => {
  console.log(`BCM POS Printer Bridge aktif di http://${HOST}:${PORT}`);
  console.log('Hanya menerima koneksi lokal. Printer LAN harus mendukung ESC/POS RAW TCP port 9100.');
  if (!TOKEN) console.warn('PERINGATAN: atur BCM_PRINTER_BRIDGE_TOKEN sebelum digunakan.');
});
