import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { approvalFromEmail, mailEnv, mailFixture } from './test-mail.js';

const entry = fileURLToPath(new URL('../hostinger.cjs', import.meta.url));
const accountEntry = fileURLToPath(new URL('./account.js', import.meta.url));

test('Hostinger memerlukan pengaturan MySQL dan tidak mencoba Supabase', () => {
  const result = spawnSync(process.execPath, [entry], {
    encoding: 'utf8', timeout: 5000, windowsHide: true,
    env: {
      ...process.env, VERCEL: '', SUPABASE_DB_URL: 'invalid-url',
      DB_NAME: '', DB_USER: '', DB_PASSWORD: '',
    },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DB_NAME, DB_USER, DB_PASSWORD/);
  assert.doesNotMatch(result.stderr, /Invalid URL/);
});

test('Hostinger membuat skema dan menjalankan alur laporan di MySQL atau MariaDB', {
  skip: !process.env.BAYNET_MYSQL_TEST_DATABASE, timeout: 45000,
}, async t => {
  const env = {
    ...process.env, ...mailEnv, BAYNET_ORIGIN:'http://baynet.localhost:3001', DB_NAME: process.env.BAYNET_MYSQL_TEST_DATABASE,
    VERCEL: '', SUPABASE_DB_URL: 'invalid-url', PORT: '0', HOST: '127.0.0.1',
    BAYNET_DEMO: '1', BAYNET_DEMO_PASSWORD: randomUUID(), BAYNET_SECURE_COOKIE: '0',
  };
  const child = spawn(process.execPath, [...mailFixture, entry], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env,
  });
  const sent = [];
  child.on('message', email => sent.push(email));
  const exited = once(child, 'exit');
  t.after(async () => { if (child.exitCode === null) child.kill(); await exited; });
  let diagnostic = '';
  child.stderr.on('data', chunk => { diagnostic += chunk; });
  const url = await Promise.race([
    once(child.stdout, 'data').then(([chunk]) => String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]),
    exited.then(() => assert.fail(diagnostic)),
  ]);
  assert.ok(url);
  const request = (path, body, cookie) => fetch(url + '/api' + path, {
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
  });
  const meta = await request('/meta');
  assert.equal(meta.status, 200);
  assert.equal((await meta.json()).demo, false);

  const suffix = randomUUID().slice(0, 12);
  const password = randomUUID();
  async function register(division, withDuplicate = false) {
    const username = `${division.toLowerCase()}.${suffix}`;
    const input = { username, password, name: 'Penguji BAYNET', division };
    if (withDuplicate) {
      const attempts = await Promise.all([request('/register', input), request('/register', input)]);
      assert.deepEqual(attempts.map(response => response.status).sort(), [201, 409]);
    } else {
      assert.equal((await request('/register', input)).status, 201);
    }
    assert.equal((await request('/login', { username, password })).status, 403);
    const approval = approvalFromEmail(sent.find(email => email.text.includes(username)));
    const reviewDivisions = division === 'Supervisor' ? ['Helpdesk'] : [];
    assert.equal((await request('/register/approval', {...approval, reviewDivisions})).status, 200);
    return login(username);
  }

  async function login(username) {
    const result = await request('/login', { username, password });
    assert.equal(result.status, 200);
    return result.headers.get('set-cookie').split(';')[0];
  }

  const staff = await register('Helpdesk', true);
  const supervisor = await register('Supervisor');
  const managerUsername = 'manajer.' + suffix;
  const createdManager = spawnSync(process.execPath, [accountEntry, '--username', managerUsername,
    '--name', 'Penguji BAYNET', '--division', 'Manajer', '--review', 'Helpdesk'], {
    env: {...env, BAYNET_DB_DRIVER:'mysql', BAYNET_ACCOUNT_PASSWORD:password},
    encoding:'utf8', windowsHide:true, timeout:10000,
  });
  assert.ifError(createdManager.error);
  assert.equal(createdManager.status, 0, createdManager.stderr);
  const manager = await login(managerUsername);
  const draft = {
    date: '2026-04-01', shift: 'Pagi',
    activities: [{ activity: 'Tiket', result: 'Selesai', obstacle: '', followUp: '', detail: '' }],
  };
  const drafts = await Promise.all([request('/reports', draft, staff), request('/reports', draft, staff)]);
  assert.deepEqual(drafts.map(response => response.status).sort(), [201, 409]);
  let { report } = await drafts.find(response => response.status === 201).json();
  const path = '/reports/' + report.id;
  const bytes = Buffer.from('%PDF-1.6\n%%EOF');
  const attached = await request(path + '/attachments', { name: 'bukti.pdf', mime: 'application/pdf', data: bytes.toString('base64') }, staff);
  assert.equal(attached.status, 201);
  ({ report } = await attached.json());
  const downloaded = await request('/attachments/' + report.attachments[0].id, undefined, staff);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), bytes);

  for (const [action, cookie, status] of [['submit', staff, 'submitted'], ['review', supervisor, 'supervisor_approved'], ['review', manager, 'approved']]) {
    const response = await request(path + '/' + action, { version: report.version, action: 'approve' }, cookie);
    assert.equal(response.status, 200, await response.clone().text());
    ({ report } = await response.json());
    assert.equal(report.status, status);
  }
  const listing = await request('/reports?date=' + draft.date, undefined, staff);
  const { reports } = await listing.json();
  assert.deepEqual(reports.map(item => item.id), [report.id]);
});
