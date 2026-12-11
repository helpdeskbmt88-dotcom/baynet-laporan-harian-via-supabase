import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { attachmentDivisions, divisions, host, operational, port, regularDivisions, root, shifts, todayWIB } from './config.js';
import { authenticate, closeSession, makeSession, sessionUser } from './accounts.js';
import { approveRegistration, registerAccount, showRegistrationApproval } from './registration.js';
import { hasDemo, seedDemo } from './seed.js';
import { ApiError, addAttachment, attachment, deleteReport, getReport, listReports, reviewReport, saveReport, submitReport, summary } from './reports.js';
import { summarizeWork } from './ai-summary.js';
import { databaseDriver } from './db.js';

if (databaseDriver === 'sqlite' && !process.env.VERCEL && process.env.BAYNET_DEMO !== '0' && process.env.BAYNET_DEMO_PASSWORD && process.env.NODE_ENV !== 'production') await seedDemo();
const app = express();
app.disable('x-powered-by');
if (process.env.VERCEL === '1' || Boolean(process.env.LAMBDA_TASK_ROOT) || process.env.BAYNET_TRUST_PROXY === '1' || process.env.BAYNET_DB_DRIVER === 'mysql') {
  app.set('trust proxy', 1);
}
const clientIp = req => req.ip || req.socket.remoteAddress || 'local';
function makeRateLimiter({ max, windowMs, message }) {
  const buckets = new Map();
  const prune = now => {
    for (const [key, entry] of buckets) {
      if (entry.expires <= now) buckets.delete(key);
    }
    while (buckets.size > 5000) buckets.delete(buckets.keys().next().value);
  };
  return {
    check(key) {
      const now = Date.now();
      const entry = buckets.get(key);
      if (entry?.expires > now && entry.count >= max) throw new ApiError(429, message);
    },
    hit(key) {
      const now = Date.now();
      if (buckets.size > 1000) prune(now);
      const entry = buckets.get(key);
      buckets.set(key, entry?.expires > now ? { ...entry, count: entry.count + 1 } : { count: 1, expires: now + windowMs });
    },
    clear(key) { buckets.delete(key); },
  };
}
const loginLimiter = makeRateLimiter({ max: 15, windowMs: 600000, message: 'Terlalu banyak percobaan. Coba lagi dalam sepuluh menit.' });
const registerLimiter = makeRateLimiter({ max: 20, windowMs: 600000, message: 'Terlalu banyak pengajuan pendaftaran. Coba lagi nanti.' });
const approvalLimiter = makeRateLimiter({ max: 20, windowMs: 600000, message: 'Terlalu banyak percobaan persetujuan. Coba lagi nanti.' });
const n8nLimiter = makeRateLimiter({ max: 20, windowMs: 600000, message: 'Terlalu banyak permintaan API tidak valid. Coba lagi nanti.' });
const aiSummaryLimiter = makeRateLimiter({ max: 30, windowMs: 600000, message: 'Terlalu banyak permintaan ringkasan AI. Coba lagi beberapa menit lagi.' });
const api = express.Router();
const cookie = 'baynet_session';
const secureCookie = process.env.BAYNET_SECURE_COOKIE === '0'
  ? false
  : process.env.VERCEL === '1'
    || Boolean(process.env.LAMBDA_TASK_ROOT)
    || process.env.BAYNET_SECURE_COOKIE === '1'
    || process.env.NODE_ENV === 'production'
    || process.env.BAYNET_ORIGIN?.startsWith('https://');
const cookieOptions = { httpOnly:true, sameSite:'strict', path:'/', secure:secureCookie };
const tokenFrom = req => req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(cookie+'='))?.slice(cookie.length+1);
const defaultCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

app.use((req,res,next) => {
  res.set('X-Content-Type-Options','nosniff');
  res.set('X-Frame-Options','DENY');
  res.set('Referrer-Policy','strict-origin-when-cross-origin');
  res.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.set('Cross-Origin-Opener-Policy','same-origin');
  res.set('Cross-Origin-Resource-Policy','same-origin');
  res.set('X-Permitted-Cross-Domain-Policies','none');
  res.set('Content-Security-Policy', defaultCsp);
  if (secureCookie || req.secure || req.get('x-forwarded-proto') === 'https') {
    res.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  }
  next();
});

api.use((req,res,next) => {
  res.set('Cache-Control','no-store');
  res.set('X-Content-Type-Options','nosniff');
  // Same-origin writes also work through Vite's local development proxy.
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const origin = req.get('Origin');
    if (req.get('Sec-Fetch-Site') === 'cross-site') return next(new ApiError(403,'Permintaan lintas situs ditolak.'));
    if (origin) {
      let source;
      try { source = new URL(origin); } catch { return next(new ApiError(403,'Asal permintaan tidak valid.')); }
      const local = ['localhost','127.0.0.1','[::1]'];
      const allowed = source.host === req.get('host') || (local.includes(source.hostname) && local.includes(req.hostname)) || origin === process.env.BAYNET_ORIGIN;
      if (!allowed) return next(new ApiError(403,'Asal permintaan tidak diizinkan.'));
    }
  }
  next();
});
api.use(express.json({ limit:'4600kb' }));
const registrationDivisions = divisions.filter(division => division !== 'Manajer');
api.get('/meta', async (_req,res) => res.json({divisions,registrationDivisions,attachmentDivisions,regularDivisions,shifts,today:todayWIB(),demo:await hasDemo()}));
api.post('/register', async (req,res) => {
  const ip = clientIp(req);
  registerLimiter.check(ip);
  registerLimiter.hit(ip);
  const { username, name, division, password } = req.body || {};
  if (!registrationDivisions.includes(division)) throw new ApiError(400,'Pilih divisi yang tersedia.');
  await registerAccount({ username, name, division, password });
  res.status(201).json({ok:true,pending:true});
});
api.get('/register/approval', showRegistrationApproval);
api.post('/register/approval', async (req,res) => {
  const ip = clientIp(req);
  approvalLimiter.check(ip);
  approvalLimiter.hit(ip);
  await approveRegistration(req.body || {});
  res.json({ok:true});
});
api.post('/login', async (req,res) => {
  const ip = clientIp(req);
  loginLimiter.check(ip);
  const user = await authenticate(req.body?.username,req.body?.password);
  if (!user) {
    loginLimiter.hit(ip);
    throw new ApiError(401,'Nama pengguna atau kata sandi salah.');
  }
  loginLimiter.clear(ip);
  await closeSession(tokenFrom(req));
  res.cookie(cookie,await makeSession(user.id),{...cookieOptions,maxAge:12*3600000}).json({user});
});
api.post('/logout', async (req,res) => { await closeSession(tokenFrom(req)); res.clearCookie(cookie,cookieOptions).json({ok:true}); });
const n8nKey = process.env.BAYNET_N8N_API_KEY;
const n8nDivisions = process.env.BAYNET_N8N_DIVISIONS?.split(',').map(division => division.trim()) ?? [];
const validN8nKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const n8nEnabled = validN8nKey(n8nKey) && n8nDivisions.length > 0 && n8nDivisions.every(division => operational.includes(division));

api.all('/integrations/n8n/reports', async (req,res) => {
  if (!n8nEnabled) throw new ApiError(503,'Integrasi n8n belum dikonfigurasi.');
  const ip = clientIp(req);
  n8nLimiter.check(ip);
  const key = req.get('X-Baynet-Api-Key');
  if (!validN8nKey(key) || !timingSafeEqual(Buffer.from(key,'hex'), Buffer.from(n8nKey,'hex'))) {
    n8nLimiter.hit(ip);
    throw new ApiError(401,'API key BAYNET tidak valid.');
  }
  n8nLimiter.clear(ip);
  if (!['GET','HEAD'].includes(req.method)) {
    res.set('Allow','GET, HEAD');
    throw new ApiError(405,'Integrasi n8n hanya mendukung pembacaan laporan.');
  }
  if (req.query.status !== undefined && req.query.status !== 'approved') {
    throw new ApiError(400,'Integrasi n8n hanya menampilkan laporan yang disetujui final.');
  }
  // Reuse the manager's division visibility without signing in as a real user.
  const reader = {role:'manager',reviewDivisions:n8nDivisions};
  res.json({reports:await listReports(reader,{...req.query,status:'approved'})});
});
api.use(async (req,_res,next) => {
  req.user = await sessionUser(tokenFrom(req));
  next(req.user ? undefined : new ApiError(401,'Silakan masuk untuk melanjutkan.'));
});
api.get('/me', (req,res) => res.json({user:req.user}));
api.get('/summary', async (req,res) => res.json(await summary(req.user,req.query)));
api.use((req,_res,next) => next(req.user.role === 'director' ? new ApiError(403,'Akun Direktur memiliki akses ringkasan.') : undefined));
api.get('/reports', async (req,res) => res.json({reports:await listReports(req.user,req.query)}));
api.post('/reports', async (req,res) => res.status(201).json({report:await saveReport(req.user,null,req.body || {})}));
api.param('id', (req,_res,next,id) => {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return next(new ApiError(404,'Data tidak ditemukan.'));
  req.recordId = Number(id);
  next();
});
api.get('/reports/:id', async (req,res) => res.json({report:await getReport(req.user,req.recordId)}));
api.post('/reports/:id/ai-summary', async (req,res) => {
  const report = await getReport(req.user,req.recordId);
  if (!report.canReview) throw new ApiError(403,'Ringkasan AI hanya tersedia untuk peninjau laporan.');
  const key = 'user:' + req.user.id;
  aiSummaryLimiter.check(key);
  aiSummaryLimiter.hit(key);
  res.json({points:await summarizeWork(report.activities), version:report.version});
});
api.put('/reports/:id', async (req,res) => res.json({report:await saveReport(req.user,req.recordId,req.body || {})}));
api.delete('/reports/:id', async (req,res) => { await deleteReport(req.user,req.recordId,req.body?.version); res.json({ok:true}); });
api.post('/reports/:id/submit', async (req,res) => res.json({report:await submitReport(req.user,req.recordId,req.body?.version)}));
api.post('/reports/:id/review', async (req,res) => res.json({report:await reviewReport(req.user,req.recordId,req.body || {})}));
api.post('/reports/:id/attachments', async (req,res) => res.status(201).json({report:await addAttachment(req.user,req.recordId,req.body || {})}));
api.delete('/attachments/:id', async (req,res) => res.json({report:await attachment(req.user,req.recordId,true)}));
api.get('/attachments/:id', async (req,res) => {
  const file = await attachment(req.user,req.recordId);
  res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
  if (req.query.preview === '1' && ['image/png','image/jpeg','image/webp'].includes(file.mime)) {
    res.setHeader('Content-Disposition', 'inline');
    res.type(file.mime).send(file.data);
  } else res.attachment(file.name).type(file.mime).send(file.data);
});
api.use((_req,_res,next) => next(new ApiError(404,'Endpoint tidak ditemukan.')));
app.use('/api',api);
const dist = path.join(root,'dist');
if (existsSync(path.join(dist,'index.html'))) {
  app.use(express.static(dist, { dotfiles:'deny', index:false }));
  app.get(/.*/, (_req,res) => res.sendFile(path.join(dist,'index.html')));
}
app.use((error,_req,res,_next) => {
  let {status,message} = error;
  if (!(error instanceof ApiError)) {
    if (error.type === 'entity.too.large') { status=413; message='File terlalu besar untuk diunggah.'; }
    else if (error.type === 'entity.parse.failed') { status=400; message='Isi permintaan bukan JSON yang valid.'; }
    else { console.error(error); status=500; message='Terjadi kesalahan saat memproses data. Coba lagi.'; }
  }
  res.status(status).json({error:message,...(error.fields ? {fields:error.fields} : {})});
});
export default app;
export function startServer() {
  const server = app.listen(port,host,error => {
    if (error) {
      console.error('Server gagal dimulai: ' + error.message);
      process.exitCode = 1;
      return;
    }
    const actualPort = server.address().port;
    console.log(`BAYNET berjalan di http://${host}:${actualPort}`);
    if (host === '127.0.0.1') console.log(`Domain lokal BAYNET: http://baynet.localhost:${actualPort}`);
  });
  return server;
}
if (!process.env.VERCEL && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startServer();
