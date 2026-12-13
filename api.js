// بيان إيديوكيشن — كل مسارات الـ API.
// ملف واحد بيشتغل في مكانين: Cloudflare Worker (D1 + R2) و سيرفر Node للتجربة المحلية.

import { hashPassword, verifyPassword, randomHex, signToken, checkToken } from './auth.js';

const JSON_H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const SESSION_TTL_S = 60 * 60 * 24 * 30; // 30 يوم
const COOKIE = 'bayan_sid';
const MAX_PROOF_CHARS = 1_600_000; // ~1.2 ميجا صورة

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const now = () => new Date().toISOString();
const ok = (data) => new Response(JSON.stringify(data), { headers: JSON_H });
const fail = (message, status = 400) => new Response(JSON.stringify({ error: message }), { status, headers: JSON_H });

function getCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    throw new HttpError(400, 'البيانات المرسلة مش مفهومة');
  }
}

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function normPhone(v) {
  const digits = String(v || '').replace(/[^\d+]/g, '');
  if (!digits) return null;
  if (digits.length < 7) return null;
  return digits;
}

function publicUser(u) {
  return { id: u.id, name: u.name, phone: u.phone, email: u.email, is_admin: !!u.is_admin };
}

async function newSessionCookie(env, userId) {
  const token = randomHex(24);
  const expires = new Date(Date.now() + SESSION_TTL_S * 1000).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)')
    .bind(token, userId, now(), expires)
    .run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_S}`;
}

async function currentUser(request, env) {
  const token = getCookie(request, COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT s.expires_at AS session_expires, u.id, u.name, u.phone, u.email, u.is_admin FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  )
    .bind(token)
    .first();
  if (!row) return null;
  if (new Date(row.session_expires).getTime() < Date.now()) return null;
  return row;
}

async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new HttpError(401, 'لازم تسجّل دخول الأول');
  return user;
}

async function requireAdmin(request, env) {
  const user = await requireUser(request, env);
  if (!user.is_admin) throw new HttpError(403, 'الصفحة دي للمدرّس بس');
  return user;
}

async function enrolled(env, userId, courseId) {
  const row = await env.DB.prepare('SELECT 1 AS x FROM enrollments WHERE user_id = ? AND course_id = ?').bind(userId, courseId).first();
  return !!row;
}

// ---------- الحساب ----------

async function register(request, env) {
  const b = await readJson(request);
  const name = clean(b.name, 80);
  const password = typeof b.password === 'string' ? b.password : '';
  const phone = normPhone(b.phone);
  const email = clean(b.email, 120).toLowerCase() || null;

  if (name.length < 2) throw new HttpError(400, 'اكتب اسمك');
  if (!phone && !email) throw new HttpError(400, 'اكتب رقم الموبايل أو الإيميل');
  if (password.length < 6) throw new HttpError(400, 'الباسورد لازم ٦ حروف على الأقل');

  if (phone) {
    const dup = await env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first();
    if (dup) throw new HttpError(409, 'الرقم ده مسجّل قبل كده، جرّب تسجيل الدخول');
  }
  if (email) {
    const dup = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (dup) throw new HttpError(409, 'الإيميل ده مسجّل قبل كده، جرّب تسجيل الدخول');
  }

  const { salt, hash } = await hashPassword(password);
  const id = 'u_' + randomHex(8);
  await env.DB.prepare(
    'INSERT INTO users (id, name, phone, email, password_hash, password_salt, is_admin, created_at) VALUES (?,?,?,?,?,?,0,?)'
  )
    .bind(id, name, phone, email, hash, salt, now())
    .run();

  const res = ok({ user: { id, name, phone, email, is_admin: 0 } });
  res.headers.append('set-cookie', await newSessionCookie(env, id));
  return res;
}

async function login(request, env) {
  const b = await readJson(request);
  const identifier = clean(b.identifier, 120);
  const password = typeof b.password === 'string' ? b.password : '';
  if (!identifier || !password) throw new HttpError(400, 'اكتب بيانات الدخول');

  const phone = normPhone(identifier);
  const email = identifier.toLowerCase();
  const user = await env.DB.prepare(
    'SELECT * FROM users WHERE (phone IS NOT NULL AND phone = ?) OR (email IS NOT NULL AND email = ?) LIMIT 1'
  )
    .bind(phone, email)
    .first();

  if (!user) throw new HttpError(401, 'مفيش حساب بالبيانات دي');
  const good = await verifyPassword(password, user.password_salt, user.password_hash);
  if (!good) throw new HttpError(401, 'الباسورد غلط');

  const res = ok({ user: publicUser(user) });
  res.headers.append('set-cookie', await newSessionCookie(env, user.id));
  return res;
}

async function logout(request, env) {
  const token = getCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  const res = ok({ ok: true });
  res.headers.append('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
}

async function me(request, env) {
  const user = await currentUser(request, env);
  if (!user) return ok({ user: null, enrollments: [], orders: [] });

  const en = await env.DB.prepare('SELECT course_id FROM enrollments WHERE user_id = ?').bind(user.id).all();
  const orders = await env.DB.prepare(
    `SELECT o.id, o.course_id, o.status, o.created_at, o.decided_at, o.method, o.amount_cents,
            c.grade, c.term, c.title AS course_title
     FROM orders o JOIN courses c ON c.id = o.course_id
     WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 50`
  )
    .bind(user.id)
    .all();

  return ok({
    user: publicUser(user),
    enrollments: (en.results || []).map((r) => r.course_id),
    orders: orders.results || [],
  });
}

// ---------- الكورسات ----------

async function listCourses(request, env) {
  const user = await currentUser(request, env);
  const courses = await env.DB.prepare(
    `SELECT c.id, c.grade, c.term, c.title, c.subtitle, c.price_cents, c.currency, c.sort,
            (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lesson_count
     FROM courses c WHERE c.is_test = 0 ORDER BY c.sort`
  ).all();

  const mine = new Set();
  if (user) {
    const en = await env.DB.prepare('SELECT course_id FROM enrollments WHERE user_id = ?').bind(user.id).all();
    for (const r of en.results || []) mine.add(r.course_id);
  }

  return ok({
    courses: (courses.results || []).map((c) => ({ ...c, enrolled: mine.has(c.id) })),
    payment: paymentInfo(env),
    logged_in: !!user,
  });
}

async function getCourse(request, env, courseId) {
  const user = await currentUser(request, env);
  const course = await env.DB.prepare(
    'SELECT id, grade, term, title, subtitle, price_cents, currency FROM courses WHERE id = ?'
  )
    .bind(courseId)
    .first();
  if (!course) throw new HttpError(404, 'الكورس مش موجود');

  const isEnrolled = user ? await enrolled(env, user.id, course.id) : false;
  const lessons = await env.DB.prepare(
    'SELECT id, title, sort, is_free, video_key, youtube_id FROM lessons WHERE course_id = ? ORDER BY sort'
  )
    .bind(course.id)
    .all();

  let myOrder = null;
  if (user) {
    myOrder = await env.DB.prepare(
      'SELECT id, status, created_at, decided_at FROM orders WHERE user_id = ? AND course_id = ? ORDER BY created_at DESC LIMIT 1'
    )
      .bind(user.id, course.id)
      .first();
  }

  return ok({
    course: { ...course, enrolled: isEnrolled },
    lessons: (lessons.results || []).map((l) => ({
      id: l.id,
      title: l.title,
      is_free: !!l.is_free,
      has_video: !!(l.video_key || l.youtube_id),
      locked: !isEnrolled && !l.is_free,
    })),
    order: myOrder || null,
    payment: paymentInfo(env),
    logged_in: !!user,
  });
}

function paymentInfo(env) {
  return {
    vodafone: env.VODAFONE_NUMBER || null,
    instapay: env.INSTAPAY_NAME || null,
    whatsapp: env.CONTACT_WHATSAPP || null,
    currency: env.CURRENCY || 'EGP',
  };
}

// ---------- الطلبات ----------

async function createOrder(request, env) {
  const user = await requireUser(request, env);
  const b = await readJson(request);
  const courseId = clean(b.courseId, 40);
  const method = clean(b.method, 20);
  const senderRef = clean(b.senderRef, 120) || null;
  const note = clean(b.note, 500) || null;
  const proof = typeof b.proof === 'string' ? b.proof : '';

  if (!['vodafone', 'instapay'].includes(method)) throw new HttpError(400, 'اختار طريقة التحويل');
  const course = await env.DB.prepare('SELECT id FROM courses WHERE id = ?').bind(courseId).first();
  if (!course) throw new HttpError(404, 'الكورس مش موجود');
  if (await enrolled(env, user.id, courseId)) throw new HttpError(409, 'الكورس ده مفتوح عندك بالفعل');
  if (!proof.startsWith('data:image/')) throw new HttpError(400, 'ارفع صورة التحويل');
  if (proof.length > MAX_PROOF_CHARS) throw new HttpError(413, 'الصورة كبيرة، جرّب صورة أصغر');

  const pending = await env.DB.prepare("SELECT id FROM orders WHERE user_id = ? AND course_id = ? AND status = 'pending'")
    .bind(user.id, courseId)
    .first();
  if (pending) throw new HttpError(409, 'عندك طلب مستني المراجعة على الكورس ده');

  const id = 'o_' + randomHex(8);
  await env.DB.prepare(
    "INSERT INTO orders (id, user_id, course_id, method, amount_cents, sender_ref, note, proof_data, status, created_at) VALUES (?,?,?,?,NULL,?,?,?,'pending',?)"
  )
    .bind(id, user.id, courseId, method, senderRef, note, proof, now())
    .run();

  return ok({ order: { id, status: 'pending' } });
}

async function listOrders(request, env) {
  await requireAdmin(request, env);
  const rows = await env.DB.prepare(
    `SELECT o.id, o.method, o.sender_ref, o.note, o.status, o.created_at, o.decided_at, o.amount_cents,
            u.name AS student_name, u.phone AS student_phone, u.email AS student_email,
            c.grade, c.term, c.title AS course_title
     FROM orders o JOIN users u ON u.id = o.user_id JOIN courses c ON c.id = o.course_id
     ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.created_at DESC LIMIT 200`
  ).all();
  const list = (rows.results || []).map((o) => ({ ...o, proof: `/api/orders/${o.id}/proof` }));

  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const o of list) counts[o.status] = (counts[o.status] || 0) + 1;
  return ok({ orders: list, counts });
}

async function getProof(request, env, orderId) {
  await requireAdmin(request, env);
  const row = await env.DB.prepare('SELECT proof_data FROM orders WHERE id = ?').bind(orderId).first();
  if (!row || !row.proof_data) throw new HttpError(404, 'مفيش صورة');
  const [, meta, b64] = row.proof_data.match(/^data:([^;]+);base64,(.*)$/) || [];
  if (!b64) throw new HttpError(404, 'مفيش صورة');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': meta || 'image/jpeg', 'cache-control': 'private, no-store' } });
}

async function decideOrder(request, env, orderId) {
  const admin = await requireAdmin(request, env);
  const b = await readJson(request);
  const action = clean(b.action, 10);
  if (!['approve', 'reject'].includes(action)) throw new HttpError(400, 'قرار غير معروف');

  const order = await env.DB.prepare('SELECT id, user_id, course_id, status FROM orders WHERE id = ?').bind(orderId).first();
  if (!order) throw new HttpError(404, 'الطلب مش موجود');
  if (order.status !== 'pending') throw new HttpError(409, 'الطلب ده اتقرر قبل كده');

  if (action === 'approve') {
    const exists = await enrolled(env, order.user_id, order.course_id);
    if (!exists) {
      await env.DB.prepare('INSERT INTO enrollments (id, user_id, course_id, order_id, created_at) VALUES (?,?,?,?,?)')
        .bind('e_' + randomHex(8), order.user_id, order.course_id, order.id, now())
        .run();
    }
  }

  await env.DB.prepare('UPDATE orders SET status = ?, decided_at = ? WHERE id = ?')
    .bind(action === 'approve' ? 'approved' : 'rejected', now(), orderId)
    .run();

  return ok({ order: { id: orderId, status: action === 'approve' ? 'approved' : 'rejected' }, by: admin.name });
}

// ---------- إدارة الدروس والأسعار (المدرّس بس) ----------

export function parseYouTubeId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return s;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/shorts\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
    /(?:youtube\.com\/live\/)([\w-]{11})/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) return m[1];
  }
  return null;
}

async function addLesson(request, env) {
  await requireAdmin(request, env);
  const b = await readJson(request);
  const courseId = clean(b.courseId, 40);
  const title = clean(b.title, 120);
  const ytId = parseYouTubeId(b.youtubeUrl);
  if (!courseId) throw new HttpError(400, 'اختار الكورس');
  if (title.length < 2) throw new HttpError(400, 'اكتب اسم الدرس');
  if (!ytId) throw new HttpError(400, 'رابط يوتيوب مش مفهوم');

  const course = await env.DB.prepare('SELECT id FROM courses WHERE id = ?').bind(courseId).first();
  if (!course) throw new HttpError(404, 'الكورس مش موجود');

  const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM lessons WHERE course_id = ?').bind(courseId).first();
  const sort = Number(maxRow && maxRow.m ? maxRow.m : 0) + 10;
  const id = 'l_' + randomHex(6);
  await env.DB.prepare(
    'INSERT INTO lessons (id, course_id, title, sort, video_key, youtube_id, is_free) VALUES (?,?,?,?,NULL,?,0)'
  )
    .bind(id, courseId, title, sort, ytId)
    .run();
  return ok({ lesson: { id, title, course_id: courseId, youtube_id: ytId, sort } });
}

async function deleteLesson(request, env, lessonId) {
  await requireAdmin(request, env);
  await env.DB.prepare('DELETE FROM lessons WHERE id = ?').bind(lessonId).run();
  return ok({ deleted: true });
}

async function setCoursePrice(request, env, courseId) {
  await requireAdmin(request, env);
  const b = await readJson(request);
  const price = b.price === null || b.price === '' ? null : Number(b.price);
  if (price !== null && (!Number.isFinite(price) || price < 0)) throw new HttpError(400, 'السعر مش صح');
  const cents = price === null ? null : Math.round(price * 100);
  const currency = clean(b.currency, 3) || 'EGP';
  await env.DB.prepare('UPDATE courses SET price_cents = ?, currency = ? WHERE id = ?').bind(cents, currency, courseId).run();
  return ok({ course: { id: courseId, price_cents: cents, currency } });
}

// ---------- الفيديو المحمي ----------

async function lessonVideo(request, env, lessonId) {
  const user = await requireUser(request, env);
  const lesson = await env.DB.prepare('SELECT id, course_id, video_key, youtube_id, is_free FROM lessons WHERE id = ?').bind(lessonId).first();
  if (!lesson) throw new HttpError(404, 'الدرس مش موجود');

  const allowed = lesson.is_free || (await enrolled(env, user.id, lesson.course_id));
  if (!allowed) throw new HttpError(403, 'الدرس ده للمشتركين بس');

  // فيديو يوتيوب غير معلن: الرابط بيتسلّم للمشترك بس
  if (lesson.youtube_id) {
    return ok({
      type: 'youtube',
      embed: `https://www.youtube-nocookie.com/embed/${lesson.youtube_id}?rel=0&modestbranding=1&playsinline=1`,
      watch: `https://youtu.be/${lesson.youtube_id}`,
    });
  }
  if (!lesson.video_key) throw new HttpError(404, 'الدرس ده لسه مفيش فيه فيديو');

  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 4; // الرابط بيصلح 4 ساعات
  const token = await signToken(env.MEDIA_SECRET, `${lesson.id}:${exp}`);
  return ok({ url: `/media/${lesson.id}?e=${exp}&t=${token}`, expires_in: 4 * 60 * 60 });
}

function parseRange(header, size) {
  const m = /bytes=(\d*)-(\d*)/.exec(header || '');
  if (!m) return null;
  const start = m[1] ? parseInt(m[1], 10) : 0;
  const end = m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
  if (Number.isNaN(start) || start > end) return null;
  return { start, end };
}

async function serveMedia(request, env, lessonId, url) {
  const exp = Number(url.searchParams.get('e') || 0);
  const token = url.searchParams.get('t') || '';
  if (!exp || exp * 1000 < Date.now()) return new Response('الرابط انتهى', { status: 403 });
  const good = await checkToken(env.MEDIA_SECRET, `${lessonId}:${exp}`, token);
  if (!good) return new Response('ممنوع', { status: 403 });

  const lesson = await env.DB.prepare('SELECT video_key FROM lessons WHERE id = ?').bind(lessonId).first();
  if (!lesson || !lesson.video_key) return new Response('مفيش فيديو', { status: 404 });
  if (!env.BUCKET) return new Response('مخزن الفيديو مش متظبط', { status: 503 });

  const head = await env.BUCKET.head(lesson.video_key);
  if (!head) return new Response('مفيش فيديو', { status: 404 });
  const size = head.size;

  const range = parseRange(request.headers.get('range'), size);
  const obj = await env.BUCKET.get(lesson.video_key, range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : undefined);
  if (!obj) return new Response('مفيش فيديو', { status: 404 });

  const headers = {
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    'cache-control': 'private, no-store',
  };
  if (range) {
    headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
    headers['content-length'] = String(range.end - range.start + 1);
    return new Response(obj.body, { status: 206, headers });
  }
  headers['content-length'] = String(size);
  return new Response(obj.body, { status: 200, headers });
}

// ---------- التوجيه ----------

export async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  try {
    let m;
    if (path === '/api/auth/register' && method === 'POST') return await register(request, env);
    if (path === '/api/auth/login' && method === 'POST') return await login(request, env);
    if (path === '/api/auth/logout' && method === 'POST') return await logout(request, env);
    if (path === '/api/me' && method === 'GET') return await me(request, env);
    if (path === '/api/courses' && method === 'GET') return await listCourses(request, env);
    if (path === '/api/config' && method === 'GET') return ok({ payment: paymentInfo(env) });
    if ((m = path.match(/^\/api\/courses\/([\w-]+)$/)) && method === 'GET') return await getCourse(request, env, m[1]);
    if (path === '/api/orders' && method === 'POST') return await createOrder(request, env);
    if (path === '/api/orders' && method === 'GET') return await listOrders(request, env);
    if ((m = path.match(/^\/api\/orders\/([\w-]+)\/proof$/)) && method === 'GET') return await getProof(request, env, m[1]);
    if ((m = path.match(/^\/api\/orders\/([\w-]+)\/decision$/)) && method === 'POST') return await decideOrder(request, env, m[1]);
    if ((m = path.match(/^\/api\/lessons\/([\w-]+)\/video$/)) && method === 'GET') return await lessonVideo(request, env, m[1]);
    if (path === '/api/admin/lessons' && method === 'POST') return await addLesson(request, env);
    if ((m = path.match(/^\/api\/admin\/lessons\/([\w-]+)\/delete$/)) && method === 'POST') return await deleteLesson(request, env, m[1]);
    if ((m = path.match(/^\/api\/admin\/courses\/([\w-]+)\/price$/)) && method === 'POST') return await setCoursePrice(request, env, m[1]);
    if ((m = path.match(/^\/media\/([\w-]+)$/)) && method === 'GET') return await serveMedia(request, env, m[1], url);
    return fail('المسار ده مش موجود', 404);
  } catch (e) {
    if (e instanceof HttpError) return fail(e.message, e.status);
    console.error('API error:', e && e.stack ? e.stack : e);
    return fail('حصل خطأ في السيرفر، جرّب تاني', 500);
  }
}
