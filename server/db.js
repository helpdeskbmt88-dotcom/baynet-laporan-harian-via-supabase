export const databaseDriver = process.env.BAYNET_DB_DRIVER
  || (process.env.SUPABASE_DB_URL ? 'postgres' : 'sqlite');
if (!['mysql', 'postgres', 'sqlite'].includes(databaseDriver)) {
  throw new Error('BAYNET_DB_DRIVER harus mysql, postgres, atau sqlite.');
}
if (process.env.VERCEL && databaseDriver === 'sqlite') {
  throw new Error('Isi SUPABASE_DB_URL pada proyek Vercel untuk menghubungkan database BAYNET.');
}
const adapter = databaseDriver === 'mysql' ? await import('./mysql.js')
  : databaseDriver === 'postgres' ? await import('./postgres.js') : await import('./sqlite.js');
export const { db, transaction } = adapter;
export const closeDatabase = () => adapter.close?.();
