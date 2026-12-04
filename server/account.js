import { parseArgs } from 'node:util';
import { addUser, approveLeadership } from './accounts.js';
import { divisions } from './config.js';
import { closeDatabase } from './db.js';

try {
  const { values } = parseArgs({options:{
    username:{type:'string'},name:{type:'string'},division:{type:'string'},role:{type:'string'},review:{type:'string',default:''},approve:{type:'boolean'},
  }});
  const reviewDivisions = values.review.split(',').map(v => v.trim()).filter(Boolean);
  if (values.approve) {
    await approveLeadership(values.username,reviewDivisions);
    console.log('Pengajuan akun ' + values.username + ' disetujui.');
  } else {
    const password = process.env.BAYNET_ACCOUNT_PASSWORD;
    if (!password) throw new Error('Isi variabel lingkungan BAYNET_ACCOUNT_PASSWORD untuk akun baru.');
    const id = await addUser({...values,reviewDivisions,password});
    console.log('Akun ' + values.username + ' berhasil diaktifkan dengan ID ' + id + '.');
  }
} catch (error) {
  console.error(error.message.includes('UNIQUE constraint') ? 'Nama pengguna telah dipakai.' : error.message);
  console.error('Contoh: node server/account.js --username dina --name "Dina Putri" --division Helpdesk');
  console.error('Setujui pengajuan: node server/account.js --approve --username nama-akun');
  console.error('Peran: staff, supervisor, manager, director. Pilihan divisi: ' + divisions.join(', ') + '.');
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
