import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeWork } from './ai-summary.js';

test('Ringkasan mempertahankan hasil asli dan memakai AI untuk memilih konteks aktivitas', async () => {
  const old = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = 'test-key';
  try {
    const points = await summarizeWork([
      { activity: 'Periksa tagihan', result: 'Pembayaran belum diterima.', obstacle: 'Gangguan ONT', followUp: 'Hubungi pelanggan besok', detail: 'Catatan internal' },
      { activity: 'Pemasangan IPTV', result: 'Pelanggan belum memutuskan.' },
    ], async (url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      assert.equal(body.model, process.env.GROQ_MODEL || 'openai/gpt-oss-20b');
      assert.equal(body.response_format.json_schema.strict, true);
      assert.equal(body.messages[0].role, 'system');
      assert.equal(body.messages[1].role, 'user');
      assert.deepEqual(JSON.parse(body.messages[1].content), [
        { activity: 'Periksa tagihan', result: 'Pembayaran belum diterima.' },
        { activity: 'Pemasangan IPTV', result: 'Pelanggan belum memutuskan.' },
      ]);
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ includeActivity: [false, true] }) } }] }) };
    });
    assert.deepEqual(points, ['Pembayaran belum diterima.', 'Pemasangan IPTV — Pelanggan belum memutuskan.']);
    for (const content of ['{"points":["Processed payment and installed IPTV."]}', '{"includeActivity":[false]}', '{"includeActivity":[false,"true"]}']) {
      const fallback = await summarizeWork([
        { activity: 'Periksa tagihan', result: 'Pembayaran belum diterima.' },
        { activity: 'Pemasangan IPTV', result: 'Pelanggan belum memutuskan.' },
      ], async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) }));
      assert.deepEqual(fallback, ['Periksa tagihan — Pembayaran belum diterima.', 'Pemasangan IPTV — Pelanggan belum memutuskan.']);
    }
  } finally {
    if (old === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = old;
  }
});

test('Kegagalan Groq mencatat status untuk diagnosis', async () => {
  const oldKey = process.env.GROQ_API_KEY;
  const oldError = console.error;
  const logs = [];
  process.env.GROQ_API_KEY = 'test-key';
  console.error = (...args) => logs.push(args);
  try {
    await assert.rejects(() => summarizeWork([], async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'insufficient_quota' } }) })), { status: 502 });
    assert.match(JSON.stringify(logs), /429/);
    assert.match(JSON.stringify(logs), /insufficient_quota/);
  } finally {
    console.error = oldError;
    if (oldKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = oldKey;
  }
});
