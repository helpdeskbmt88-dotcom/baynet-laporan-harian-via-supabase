import { AsyncLocalStorage } from 'node:async_hooks';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';

const requiredKeys = ['DB_NAME', 'DB_USER', 'DB_PASSWORD'];
const missingKeys = requiredKeys.filter(key => !process.env[key]);
if (missingKeys.length) throw new Error(`Isi variabel Hostinger berikut: ${missingKeys.join(', ')}.`);

const port = Number(process.env.DB_PORT || 3306);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('DB_PORT tidak valid.');

const configuredHost = process.env.DB_HOST;
const host = !configuredHost || configuredHost.toLowerCase() === 'localhost' ? '127.0.0.1' : configuredHost;
const publicKeyFile = process.env.DB_SERVER_PUBLIC_KEY_FILE;
const serverPublicKey = publicKeyFile ? await readFile(publicKeyFile, 'utf8') : undefined;
const pool = mysql.createPool({
  host,
  port,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  serverPublicKey,
  charset: 'utf8mb4',
  connectionLimit: 4,
});
const active = new AsyncLocalStorage();
let ready;

function prepareSchema() {
  // Hostinger requires listen() before the database may have finished connecting.
  ready ??= (async () => {
    const schema = await readFile(new URL('./mysql-schema.sql', import.meta.url), 'utf8');
    for (const statement of schema.split(';').map(sql => sql.trim()).filter(Boolean)) {
      await pool.query(statement);
    }
  })().catch(error => {
    ready = undefined;
    throw error;
  });
  return ready;
}

async function query(sql, args) {
  await prepareSchema();
  const executor = active.getStore() ?? pool;
  const [result] = await executor.execute(sql, args);
  return result;
}

export const db = {
  all(sql, ...args) { return query(sql, args); },
  get: async (sql, ...args) => (await query(sql, args))[0],
  run(sql, ...args) { return query(sql, args); },
  insert: async (sql, ...args) => (await query(sql, args)).insertId,
};

export async function transaction(fn) {
  await prepareSchema();
  const client = await pool.getConnection();
  let reusable = true;
  try {
    await client.beginTransaction();
    // Serialize read-then-write workflows across Node.js processes.
    await client.query("SELECT value FROM settings WHERE settings.key = '__write_lock' FOR UPDATE");
    const result = await active.run(client, fn);
    await client.commit();
    return result;
  } catch (error) {
    try { await client.rollback(); } catch { reusable = false; }
    throw error;
  } finally {
    if (reusable) client.release();
    else client.destroy();
  }
}

export const close = () => pool.end();
