import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { divisions, operational } from './config.js';
import { ApiError } from './errors.js';

const digest = value => createHash('sha256').update(value).digest('hex');
export function publicUser(row) {
  if (!row) return null;
  const { id, username, name, division, role, review_divisions } = row;
  return { id, username, name, division, role, reviewDivisions: JSON.parse(review_divisions) };
}

const leadership = new Map([['Supervisor','supervisor'],['Manajer','manager'],['Direktur','director']]);

export async function addUser({ username, name, division, role = leadership.get(division) || 'staff', reviewDivisions = [], password }) {
  if (typeof username !== 'string' || !/^[\w.-]{2,60}$/.test(username) || typeof name !== 'string' || !name.trim() || name.length > 100 || !divisions.includes(division)) {
    throw new ApiError(400,'Periksa nama pengguna, nama lengkap, dan divisi.');
  }
  if (!['staff', 'supervisor', 'manager', 'director', 'pending'].includes(role) || !Array.isArray(reviewDivisions) || reviewDivisions.some(d => !operational.includes(d))) {
    throw new Error('Peran atau daftar divisi tinjauan tidak valid.');
  }
  if (role === 'pending' && (division === 'Manajer' || reviewDivisions.length)) throw new Error('Pengajuan peran tidak valid.');
  if (role !== 'pending' && (role === 'director' || division === 'Direktur') && !(division === 'Direktur' && role === 'director')) throw new Error('Peran Direktur tidak valid.');
  if (division === 'Supervisor' && role !== 'pending' && (role !== 'supervisor' || !reviewDivisions.length)) {
    throw new Error('Akun divisi Supervisor memerlukan peran supervisor dan setidaknya satu divisi tinjauan (--review).');
  }
  if (division === 'Manajer' && role !== 'manager') throw new Error('Pilih peran manager untuk divisi Manajer.');
  if (role === 'staff' && reviewDivisions.length) throw new Error('Daftar divisi tinjauan hanya berlaku untuk akun peninjau.');
  if (typeof password !== 'string' || password.length < 6 || password.length > 200) throw new ApiError(400,'Kata sandi perlu 6–200 karakter.');
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password, salt, 64).toString('hex');
  try {
    return await db.insert('INSERT INTO users(username,name,division,role,review_divisions,password_hash) VALUES(?,?,?,?,?,?)', username.toLowerCase(), name.trim(), division, role, JSON.stringify(reviewDivisions), salt + ':' + key);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY' || error.code === '23505' || error.errcode === 2067) {
      throw new ApiError(409,'Nama pengguna sudah digunakan. Pilih nama pengguna lain.');
    }
    throw error;
  }
}

export async function approveLeadership(username, reviewDivisions = []) {
  if (typeof username !== 'string' || !/^[\w.-]{2,60}$/.test(username)) throw new ApiError(400,'Isi nama pengguna yang valid.');
  const name = username.toLowerCase();
  const account = await db.get("SELECT id, division FROM users WHERE username=? AND role='pending'", name);
  if (!account || !['Supervisor','Direktur'].includes(account.division)) throw new ApiError(404,'Pengajuan akun pimpinan tidak ditemukan.');
  await activatePendingAccount(account, reviewDivisions);
}

export async function activatePendingAccount(account, reviewDivisions) {
  const role = leadership.get(account.division) || 'staff';
  if (!Array.isArray(reviewDivisions)) throw new ApiError(400,'Daftar divisi tinjauan tidak valid.');
  if (role === 'supervisor' ? !reviewDivisions.length || reviewDivisions.some(d => !operational.includes(d)) : reviewDivisions.length) {
    throw new ApiError(400,'Pilih divisi tinjauan untuk Supervisor.');
  }
  const result = await db.run("UPDATE users SET role=?, review_divisions=? WHERE id=? AND role='pending'", role, JSON.stringify([...new Set(reviewDivisions)]), account.id);
  if (!(result.affectedRows ?? result.rowCount ?? result.changes)) throw new ApiError(409,'Pengajuan akun sudah diproses.');
}

const fallbackSalt = randomBytes(16).toString('hex');
export async function authenticate(username, password) {
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200 || username.length > 60) return null;
  const row = await db.get('SELECT * FROM users WHERE username=?', username.trim().toLowerCase());
  const [salt, expected] = row?.password_hash.split(':') || [fallbackSalt, '00'.repeat(64)];
  const actual = scryptSync(password, salt, 64);
  if (!timingSafeEqual(actual, Buffer.from(expected, 'hex')) || !row) return null;
  if (row.role === 'pending') throw new ApiError(403,'Pengajuan akun masih menunggu persetujuan administrator.');
  if (row.role === 'rejected') throw new ApiError(403,'Pengajuan akun ditolak.');
  return publicUser(row);
}

export async function makeSession(userId) {
  await db.run('DELETE FROM sessions WHERE expires <= ?', Date.now());
  const token = randomBytes(32).toString('hex');
  await db.run('INSERT INTO sessions VALUES (?,?,?)', digest(token), userId, Date.now() + 12 * 3600000);
  return token;
}
export async function sessionUser(token) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return publicUser(await db.get('SELECT u.* FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?', digest(token), Date.now()));
}
export async function closeSession(token) {
  if (token) await db.run('DELETE FROM sessions WHERE token_hash=?', digest(token));
}
