import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { addUser, activatePendingAccount } from './accounts.js';
import { operational } from './config.js';
import { db, transaction } from './db.js';
import { ApiError } from './errors.js';

const approvalPath = '/api/register/approval';
const recipient = 'helpdeskbmt88@gmail.com';
const approvalLifetime = 48 * 60 * 60 * 1000;
const hash = value => createHash('sha256').update(value).digest('hex');
const keyFor = username => 'reg:' + createHash('sha256').update(username).digest('base64url');

function approvalConfig() {
  const { RESEND_API_KEY: apiKey, BAYNET_APPROVAL_FROM: from, BAYNET_ORIGIN: origin } = process.env;
  const url = URL.parse(origin ?? '');
  const localHttp = url?.protocol === 'http:' && ['localhost', 'baynet.localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!apiKey || !from || (!localHttp && url?.protocol !== 'https:') || url.username || url.password) {
    throw new ApiError(503, 'Pendaftaran sementara tidak tersedia. Hubungi administrator.');
  }
  return { apiKey, from, origin: url.origin };
}

export async function registerAccount({ username, name, division, password }) {
  if (typeof username !== 'string' || !/^[\w.-]{2,60}$/.test(username)) throw new ApiError(400, 'Periksa nama pengguna.');
  const normalized = username.toLowerCase();
  const key = keyFor(normalized);
  const { apiKey, from, origin } = approvalConfig();
  const token = randomBytes(32).toString('hex');
  const tokenHash = hash(token);
  const id = await transaction(async () => {
    const existing = await db.get('SELECT value FROM settings WHERE settings.key=?', key);
    if (existing) {
      const request = JSON.parse(existing.value);
      if (request.expires > Date.now()) throw new ApiError(409, 'Nama pengguna sudah digunakan atau sedang menunggu persetujuan.');
      await db.run("DELETE FROM users WHERE id=? AND username=? AND role='pending'", request.id, normalized);
      await db.run('DELETE FROM settings WHERE settings.key=?', key);
    }
    const id = await addUser({ username: normalized, name, division, password, role:'pending' });
    await db.run('INSERT INTO settings VALUES(?,?)', key, JSON.stringify({id, tokenHash, expires:Date.now() + approvalLifetime}));
    return id;
  });

  const link = new URL(approvalPath, origin);
  link.hash = new URLSearchParams({username:normalized, token, division}).toString();
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method:'POST', signal:AbortSignal.timeout(8000),
      headers:{ Authorization:`Bearer ${apiKey}`, 'Content-Type':'application/json' },
      body:JSON.stringify({
        from, to:[recipient], subject:'BAYNET — Persetujuan pendaftaran akun',
        text:`Pengajuan akun BAYNET\n\nNama pengguna: ${normalized}\nDivisi: ${division}\nNama lengkap: ${name.trim().replace(/\s+/g, ' ')}\n\nPeriksa data pemohon sebelum menyetujui akun. Tautan berlaku selama 48 jam.\n${link}\n\nAbaikan email ini jika pengajuan tidak dikenal.`,
      }),
    });
    if (!response.ok) throw new Error(`Layanan email merespons dengan status ${response.status}.`);
  } catch (error) {
    console.error('Pengiriman persetujuan BAYNET gagal:', error.message);
    const stillPending = await transaction(async () => {
      const request = await db.get('SELECT value FROM settings WHERE settings.key=?', key);
      if (!request || JSON.parse(request.value).tokenHash !== tokenHash) return false;
      await db.run("DELETE FROM users WHERE id=? AND username=? AND role='pending'", id, normalized);
      await db.run('DELETE FROM settings WHERE settings.key=?', key);
      return true;
    });
    if (stillPending) throw new ApiError(503, 'Email persetujuan gagal dikirim. Coba daftar lagi.');
  }
}

export async function approveRegistration({ username, token, reviewDivisions = [] }) {
  const invalid = () => new ApiError(404, 'Tautan persetujuan tidak valid, sudah dipakai, atau kedaluwarsa.');
  if (typeof username !== 'string' || !/^[\w.-]{2,60}$/.test(username) || typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw invalid();
  const normalized = username.toLowerCase();
  const key = keyFor(normalized);
  await transaction(async () => {
    const stored = await db.get('SELECT value FROM settings WHERE settings.key=?', key);
    if (!stored) throw invalid();
    const { id, expires, tokenHash } = JSON.parse(stored.value);
    if (expires <= Date.now() || !timingSafeEqual(Buffer.from(hash(token), 'hex'), Buffer.from(tokenHash, 'hex'))) throw invalid();
    const account = await db.get("SELECT id, division FROM users WHERE id=? AND username=? AND role='pending'", id, normalized);
    if (!account) throw invalid();
    await activatePendingAccount(account, reviewDivisions);
    await db.run('DELETE FROM settings WHERE settings.key=?', key);
  });
}

export function showRegistrationApproval(_req, res) {
  const nonce = randomBytes(16).toString('base64');
  res.set({
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  }).type('html').send(`<!doctype html>
<html lang="id">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Persetujuan akun BAYNET</title>
<main>
  <h1>Setujui akun BAYNET</h1>
  <p id="account"></p>
  <form id="approval" hidden>
    <fieldset id="divisions" hidden disabled>
      <legend>Divisi yang akan ditinjau Supervisor</legend>
      ${operational.map(division => `<label><input type="checkbox" name="reviewDivisions" value="${division}"> ${division}</label><br>`).join('')}
    </fieldset>
    <p><button type="submit">Setujui akun</button></p>
  </form>
  <p id="status" role="status"></p>
  <p><a href="/">Kembali ke BAYNET</a></p>
</main>
<script nonce="${nonce}">
  const form = document.getElementById('approval');
  const status = document.getElementById('status');
  const params = new URLSearchParams(location.hash.slice(1));
  const username = params.get('username');
  const token = params.get('token');
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (username && token) {
    document.getElementById('account').textContent = 'Nama pengguna: ' + username;
    form.hidden = false;
    if (params.get('division') === 'Supervisor') {
      const divisions = document.getElementById('divisions');
      divisions.hidden = false;
      divisions.disabled = false;
    }
  } else {
    status.textContent = 'Buka tautan yang dikirim lewat email persetujuan.';
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Memproses persetujuan…';
    try {
      const result = await fetch('${approvalPath}', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username, token, reviewDivisions:new FormData(form).getAll('reviewDivisions')}),
      });
      if (!result.ok) throw new Error((await result.json()).error);
      form.hidden = true;
      status.textContent = 'Akun disetujui. Pengguna sekarang dapat masuk.';
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'Gagal terhubung. Coba lagi.' : error.message;
      button.disabled = false;
    }
  });
</script>
</html>`);
}
