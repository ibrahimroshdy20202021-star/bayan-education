// سيرفر محلي للتجربة — نفس كود الـ API بالظبط، بس على Node و SQLite على الديسك.
// التشغيل: node server/dev.js   (بيشتغل على http://localhost:8787)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { handle } from './api.js';
import { seedCourses } from './seed.js';
import { hashPassword, randomHex } from './auth.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = ROOT;
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 8787);

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.join(DATA, 'videos'), { recursive: true });

// ---------- D1 على SQLite ----------
class Stmt {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.args = [];
  }
  bind(...args) {
    const s = new Stmt(this.db, this.sql);
    s.args = args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a));
    return s;
  }
  async first() {
    return this.db.prepare(this.sql).get(...this.args) || null;
  }
  async all() {
    return { results: this.db.prepare(this.sql).all(...this.args) };
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.args);
    return { success: true, changes: Number(r.changes || 0) };
  }
}
class D1Local {
  constructor(db) {
    this.db = db;
  }
  prepare(sql) {
    return new Stmt(this.db, sql);
  }
  async exec(sql) {
    this.db.exec(sql);
  }
}

// ---------- مخزن فيديو على الديسك (بديل R2) ----------
class DiskBucket {
  constructor(dir) {
    this.dir = dir;
  }
  file(key) {
    const p = path.join(this.dir, key.replace(/^videos\//, ''));
    if (!p.startsWith(this.dir)) return null;
    return fs.existsSync(p) ? p : null;
  }
  async head(key) {
    const p = this.file(key);
    if (!p) return null;
    return { size: fs.statSync(p).size, httpMetadata: { contentType: 'video/mp4' } };
  }
  async get(key, opts) {
    const p = this.file(key);
    if (!p) return null;
    const size = fs.statSync(p).size;
    let start = 0;
    let end = size - 1;
    if (opts && opts.range) {
      start = opts.range.offset;
      if (opts.range.length != null) end = Math.min(size - 1, start + opts.range.length - 1);
    }
    const stream = fs.createReadStream(p, { start, end });
    return { body: Readable.toWeb(stream), size, range: { offset: start, length: end - start + 1 } };
  }
}

const db = new DatabaseSync(path.join(DATA, 'app.db'));
db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
const DB = new D1Local(db);

await seedCourses(DB);

// حساب المدرّس
const adminPhone = process.env.ADMIN_PHONE || '01000000000';
const existingAdmin = await DB.prepare('SELECT id FROM users WHERE is_admin = 1 LIMIT 1').first();
if (!existingAdmin) {
  const password = process.env.ADMIN_PASSWORD || randomHex(6);
  const { salt, hash } = await hashPassword(password);
  await DB.prepare(
    'INSERT INTO users (id, name, phone, email, password_hash, password_salt, is_admin, created_at) VALUES (?,?,?,?,?,?,1,?)'
  )
    .bind('u_admin', 'إبراهيم رشدي', adminPhone, null, hash, salt, new Date().toISOString())
    .run();
  console.log(`[seed] admin phone=${adminPhone} password=${password}`);
}

const env = {
  DB,
  BUCKET: new DiskBucket(path.join(DATA, 'videos')),
  MEDIA_SECRET: process.env.MEDIA_SECRET || 'dev-secret-change-me',
  VODAFONE_NUMBER: process.env.VODAFONE_NUMBER || '',
  INSTAPAY_NAME: process.env.INSTAPAY_NAME || '',
  CONTACT_WHATSAPP: process.env.CONTACT_WHATSAPP || '',
  CURRENCY: process.env.CURRENCY || 'EGP',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;

    const request = new Request(url.href, {
      method: req.method,
      headers: Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : v]),
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });

    let response;
    try {
      response = await handle(request, env);
    } catch (e) {
      console.error(e);
      res.writeHead(500);
      res.end('server error');
      return;
    }

    const headers = {};
    response.headers.forEach((v, k) => {
      if (k === 'set-cookie') return;
      headers[k] = v;
    });
    const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    if (cookies.length) headers['set-cookie'] = cookies;

    res.writeHead(response.status, headers);
    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    }
    res.end();
    return;
  }

  // الملفات الثابتة
  let filePath = path.join(PUBLIC, decodeURIComponent(url.pathname));
  if (url.pathname === '/' || !path.extname(filePath)) filePath = path.join(PUBLIC, 'index.html');
  const allowed = new Set(['.html', '.css', '.js', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.ico', '.mp4', '.woff2']);
  if (!filePath.startsWith(PUBLIC) || !allowed.has(path.extname(filePath)) || filePath.includes(`${path.sep}data${path.sep}`) || !fs.existsSync(filePath)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => console.log(`بيان إيديوكيشن — شغال على http://localhost:${PORT}`));
