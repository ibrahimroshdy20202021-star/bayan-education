// نسخة تجريبية من غير سيرفر: نفس الـ API بس البيانات بتتحفظ في المتصفح (localStorage).
// بتشتغل بس لما window.BAYAN_DEMO = true. مفيش تشفير حقيقي ولا دفع ولا فيديو هنا.

(function () {
  const KEY = 'bayan_demo_v1';

  const COURSES = [
    { id: 'g9-t1', grade: 'الصف التاسع', term: 'الفصل الأول', sort: 10 },
    { id: 'g9-t2', grade: 'الصف التاسع', term: 'الفصل الثاني', sort: 20 },
    { id: 'g10-t1', grade: 'الصف العاشر', term: 'الفصل الأول', sort: 30 },
    { id: 'g10-t2', grade: 'الصف العاشر', term: 'الفصل الثاني', sort: 40 },
    { id: 'g11-t1', grade: 'الصف الحادي عشر', term: 'الفصل الأول', sort: 50 },
    { id: 'g11-t2', grade: 'الصف الحادي عشر', term: 'الفصل الثاني', sort: 60 },
    { id: 'g12-m1', grade: 'الصف الثاني عشر', term: 'منتصف الفصل الأول', sort: 70 },
    { id: 'g12-m2', grade: 'الصف الثاني عشر', term: 'منتصف الفصل الثاني', sort: 80 },
  ].map((c) => ({ ...c, title: `${c.grade} — ${c.term}`, subtitle: null, price_cents: null, currency: null }));

  const PAYMENT = { vodafone: null, instapay: null, whatsapp: null, currency: 'EGP' };

  function blank() {
    return { users: [], session: null, orders: [], enrollments: [], seq: 1 };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const db = blank();
    db.users.push({
      id: 'u_demo_admin',
      name: 'إبراهيم رشدي',
      phone: '01000000000',
      email: null,
      pass: btoa('demo1234'),
      is_admin: 1,
    });
    save(db);
    return db;
  }

  function save(db) {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      throw new Error('مساحة التخزين في المتصفح امتلت');
    }
  }

  const nextId = (db, p) => p + (db.seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  const norm = (v) => String(v || '').replace(/[^\d+]/g, '') || null;
  const pub = (u) => ({ id: u.id, name: u.name, phone: u.phone, email: u.email, is_admin: !!u.is_admin });
  const nowISO = () => new Date().toISOString();

  function meUser(db) {
    return db.session ? db.users.find((u) => u.id === db.session) || null : null;
  }

  function enrolled(db, userId, courseId) {
    return db.enrollments.some((e) => e.user_id === userId && e.course_id === courseId);
  }

  const handlers = {
    'POST /api/auth/register'(db, body) {
      const name = String(body.name || '').trim();
      const phone = norm(body.phone);
      const email = String(body.email || '').trim().toLowerCase() || null;
      const password = String(body.password || '');
      if (name.length < 2) throw new Error('اكتب اسمك');
      if (!phone && !email) throw new Error('اكتب رقم الموبايل أو الإيميل');
      if (password.length < 6) throw new Error('الباسورد لازم ٦ حروف على الأقل');
      if (phone && db.users.some((u) => u.phone === phone)) throw new Error('الرقم ده مسجّل قبل كده');
      if (email && db.users.some((u) => u.email === email)) throw new Error('الإيميل ده مسجّل قبل كده');
      const user = { id: nextId(db, 'u_'), name, phone, email, pass: btoa(password), is_admin: 0 };
      db.users.push(user);
      db.session = user.id;
      save(db);
      return { user: pub(user) };
    },
    'POST /api/auth/login'(db, body) {
      const id = String(body.identifier || '').trim();
      const phone = norm(id);
      const email = id.toLowerCase();
      const user = db.users.find((u) => (phone && u.phone === phone) || (email && u.email === email));
      if (!user) throw new Error('مفيش حساب بالبيانات دي');
      if (user.pass !== btoa(String(body.password || ''))) throw new Error('الباسورد غلط');
      db.session = user.id;
      save(db);
      return { user: pub(user) };
    },
    'POST /api/auth/logout'(db) {
      db.session = null;
      save(db);
      return { ok: true };
    },
    'GET /api/me'(db) {
      const user = meUser(db);
      if (!user) return { user: null, enrollments: [], orders: [] };
      return {
        user: pub(user),
        enrollments: db.enrollments.filter((e) => e.user_id === user.id).map((e) => e.course_id),
        orders: db.orders
          .filter((o) => o.user_id === user.id)
          .map((o) => {
            const c = COURSES.find((x) => x.id === o.course_id) || {};
            return { ...o, course_title: c.title, grade: c.grade, term: c.term };
          })
          .reverse(),
        payment: PAYMENT,
      };
    },
    'GET /api/courses'(db) {
      const user = meUser(db);
      return {
        courses: COURSES.map((c) => ({
          ...c,
          lesson_count: 0,
          enrolled: user ? enrolled(db, user.id, c.id) : false,
        })),
        payment: PAYMENT,
        logged_in: !!user,
      };
    },
    'POST /api/orders'(db, body) {
      const user = meUser(db);
      if (!user) throw new Error('لازم تسجّل دخول الأول');
      if (!['vodafone', 'instapay'].includes(body.method)) throw new Error('اختار طريقة التحويل');
      if (!String(body.proof || '').startsWith('data:image/')) throw new Error('ارفع صورة التحويل');
      if (enrolled(db, user.id, body.courseId)) throw new Error('الكورس ده مفتوح عندك بالفعل');
      if (db.orders.some((o) => o.user_id === user.id && o.course_id === body.courseId && o.status === 'pending'))
        throw new Error('عندك طلب مستني المراجعة على الكورس ده');
      const order = {
        id: nextId(db, 'o_'),
        user_id: user.id,
        course_id: body.courseId,
        method: body.method,
        sender_ref: String(body.senderRef || '') || null,
        note: String(body.note || '') || null,
        proof_data: body.proof,
        status: 'pending',
        created_at: nowISO(),
        decided_at: null,
      };
      db.orders.push(order);
      save(db);
      return { order: { id: order.id, status: 'pending' } };
    },
    'GET /api/orders'(db) {
      const user = meUser(db);
      if (!user || !user.is_admin) throw new Error('الصفحة دي للمدرّس بس');
      const orders = db.orders
        .slice()
        .reverse()
        .map((o) => {
          const u = db.users.find((x) => x.id === o.user_id) || {};
          const c = COURSES.find((x) => x.id === o.course_id) || {};
          return {
            ...o,
            student_name: u.name,
            student_phone: u.phone,
            student_email: u.email,
            course_title: c.title,
            proof: o.proof_data,
          };
        });
      const counts = { pending: 0, approved: 0, rejected: 0 };
      orders.forEach((o) => (counts[o.status] = (counts[o.status] || 0) + 1));
      return { orders, counts };
    },
  };

  function request(path, opts = {}) {
    const db = load();
    const method = opts.method || (opts.body ? 'POST' : 'GET');
    const body = opts.body || {};

    // مسارات فيها متغيّر
    let m;
    if ((m = path.match(/^\/api\/courses\/([\w-]+)$/))) {
      const user = meUser(db);
      const course = COURSES.find((c) => c.id === m[1]);
      if (!course) throw new Error('الكورس مش موجود');
      const isEnrolled = user ? enrolled(db, user.id, course.id) : false;
      const myOrder = user
        ? db.orders.filter((o) => o.user_id === user.id && o.course_id === course.id).slice(-1)[0] || null
        : null;
      return Promise.resolve({
        course: { ...course, enrolled: isEnrolled },
        lessons: [],
        order: myOrder,
        payment: PAYMENT,
        logged_in: !!user,
      });
    }
    if ((m = path.match(/^\/api\/orders\/([\w-]+)\/decision$/))) {
      const user = meUser(db);
      if (!user || !user.is_admin) throw new Error('الصفحة دي للمدرّس بس');
      const order = db.orders.find((o) => o.id === m[1]);
      if (!order) throw new Error('الطلب مش موجود');
      if (order.status !== 'pending') throw new Error('الطلب ده اتقرر قبل كده');
      if (body.action === 'approve') {
        if (!enrolled(db, order.user_id, order.course_id)) {
          db.enrollments.push({ id: nextId(db, 'e_'), user_id: order.user_id, course_id: order.course_id, created_at: nowISO() });
        }
        order.status = 'approved';
      } else {
        order.status = 'rejected';
      }
      order.decided_at = nowISO();
      save(db);
      return Promise.resolve({ order: { id: order.id, status: order.status } });
    }
    if (/^\/api\/lessons\/[\w-]+\/video$/.test(path)) {
      return Promise.reject(new Error('الفيديو مش متاح في النسخة التجريبية'));
    }

    const key = method + ' ' + path;
    const fn = handlers[key];
    if (!fn) return Promise.reject(new Error('المسار ده مش موجود'));
    try {
      return Promise.resolve(fn(db, body));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  window.BayanDemo = { request };
})();
