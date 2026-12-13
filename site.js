// بيان إيديوكيشن — الواجهة (SPA بسيطة، من غير أي مكتبات)

const appEl = document.getElementById('app');
const navEl = document.getElementById('nav');
const authEl = document.getElementById('auth-slot');
const toastEl = document.getElementById('toast');
const lightbox = document.getElementById('lightbox');

const state = {
  user: null,
  enrollments: [],
  myOrders: [],
  payment: null,
};

let returnTo = null;
let toastTimer = null;

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  if (window.BAYAN_DEMO && window.BayanDemo) return window.BayanDemo.request(path, opts);
  const res = await fetch((window.BAYAN_API || '') + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    credentials: 'include',
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || 'حصل خطأ، جرّب تاني');
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, isErr = false) {
  toastEl.textContent = msg;
  toastEl.className = 'toast' + (isErr ? ' err' : '');
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 3600);
}

function money(cents, currency) {
  if (cents == null) return null;
  const n = (cents / 100).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
  return `${n} ${currency === 'QAR' ? 'ريال قطري' : currency === 'USD' ? 'دولار' : 'جنيه'}`;
}

const STATUS = {
  pending: { label: 'مستني المراجعة', cls: 'chip-amber' },
  approved: { label: 'متفعّل', cls: 'chip-green' },
  rejected: { label: 'مرفوض', cls: 'chip-red' },
};

function statusChip(status) {
  const s = STATUS[status] || STATUS.pending;
  return `<span class="chip ${s.cls}">${s.label}</span>`;
}

function fmtDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

// ---------- الحالة ----------

async function loadSession() {
  try {
    const d = await api('/api/me');
    state.user = d.user;
    state.enrollments = d.enrollments || [];
    state.myOrders = d.orders || [];
    if (d.payment) state.payment = d.payment;
  } catch {
    state.user = null;
  }
  renderChrome();
}

function renderChrome() {
  const here = (location.hash || '#/').split('?')[0];
  navEl.innerHTML = [
    { href: '#/courses', label: 'الكورسات' },
    { href: '#/account', label: 'حسابي' },
    ...(state.user && state.user.is_admin ? [{ href: '#/admin', label: 'لوحة المدرّس' }] : []),
  ]
    .map((i) => `<a href="${i.href}" class="${here === i.href ? 'active' : ''}">${i.label}</a>`)
    .join('');

  if (state.user) {
    authEl.innerHTML = `
      <a class="btn btn-ghost btn-sm" href="#/account">${esc(state.user.name.split(' ')[0])}</a>
      <button type="button" class="btn btn-sm" data-logout>خروج</button>`;
    authEl.querySelector('[data-logout]').addEventListener('click', async () => {
      await api('/api/auth/logout', { body: {} }).catch(() => {});
      state.user = null;
      state.enrollments = [];
      state.myOrders = [];
      renderChrome();
      toast('خرجت من الحساب');
      route();
    });
  } else {
    authEl.innerHTML = `
      <a class="btn btn-ghost btn-sm" href="#/login">دخول</a>
      <a class="btn btn-primary btn-sm" href="#/register">حساب جديد</a>`;
  }
}

// ---------- الصفحة الرئيسية ----------

async function renderHome() {
  appEl.innerHTML = `
    <section class="hero">
      <span class="hero-badge">كورسات مسجّلة — المنهج القطري</span>
      <h1>بيان إيديوكيشن</h1>
      <p>كورسات النحو واللغة العربية مسجّلة بالكامل للصفوف من التاسع للثاني عشر. تشترك، تحوّل، ويتفتحلك الكورس كله بدروسه.</p>
      <div class="hero-actions">
        <a class="btn btn-gold" href="#/courses">شوف الكورسات</a>
        ${state.user ? '' : '<a class="btn btn-ghost" href="#/register">اعمل حساب طالب</a>'}
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>إزاي تشترك</h2></div>
      <div class="steps">
        <div class="step">
          <div class="step-num">١</div>
          <h3>اعمل حساب</h3>
          <p>اسمك ورقم موبايلك وباسورد. الحساب بيخلّيك ترجع للكورسات في أي وقت.</p>
        </div>
        <div class="step">
          <div class="step-num">٢</div>
          <h3>حوّل وارفع الصورة</h3>
          <p>تحويل على فودافون كاش أو إنستاباي، وبعدها ترفع صورة التحويل من صفحة الكورس.</p>
        </div>
        <div class="step">
          <div class="step-num">٣</div>
          <h3>الكورس يتفتح</h3>
          <p>أول ما نراجع التحويل، الكورس بيتفتح لحسابك على طول وبتشوف كل الدروس.</p>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>الصفوف</h2>
        <a class="hint" href="#/courses">كل الكورسات ←</a>
      </div>
      <div class="cards">
        ${[
          { g: 'الصف التاسع', t: 'الفصل الأول والفصل الثاني' },
          { g: 'الصف العاشر', t: 'الفصل الأول والفصل الثاني' },
          { g: 'الصف الحادي عشر', t: 'الفصل الأول والفصل الثاني' },
          { g: 'الصف الثاني عشر', t: 'منتصف الفصل الأول والثاني' },
        ]
          .map(
            (x) => `
          <div class="card">
            <h3>${x.g}</h3>
            <div class="meta">${x.t}</div>
            <div class="row"><a class="btn btn-ghost btn-sm" href="#/courses">الكورسات</a></div>
          </div>`
          )
          .join('')}
      </div>
    </section>`;
}

// ---------- الكورسات ----------

async function renderCourses() {
  appEl.innerHTML = '<div class="loading">بنجهّز الكورسات…</div>';
  const d = await api('/api/courses');
  state.payment = d.payment || state.payment;
  const courses = d.courses || [];
  if (!courses.length) {
    appEl.innerHTML = '<div class="empty">لسه مفيش كورسات مضافة.</div>';
    return;
  }

  const byGrade = new Map();
  for (const c of courses) {
    if (!byGrade.has(c.grade)) byGrade.set(c.grade, []);
    byGrade.get(c.grade).push(c);
  }

  appEl.innerHTML = `
    <div class="section-head" style="margin-top:0">
      <h2>الكورسات</h2>
      <span class="hint">${courses.length} كورس</span>
    </div>
    ${[...byGrade.entries()]
      .map(
        ([grade, list]) => `
      <div class="grade-block">
        <h3 class="grade-title">${esc(grade)}</h3>
        <div class="cards">
          ${list
            .map((c) => {
              const price = money(c.price_cents, c.currency);
              return `
            <div class="card">
              <div class="row">
                <span class="chip chip-gold">${esc(c.term)}</span>
                ${c.enrolled ? '<span class="chip chip-green">مفتوح عندك</span>' : ''}
              </div>
              <h3>${esc(c.title)}</h3>
              <div class="meta">${c.lesson_count ? `${c.lesson_count} درس` : 'الدروس هتتضاف قريبًا'}</div>
              <div class="row cta-row">
                <span class="meta">${price ? `<b>${price}</b>` : 'السعر: بيتحدد قريبًا'}</span>
                <a class="btn ${c.enrolled ? 'btn-ghost' : 'btn-primary'} btn-sm" href="#/course/${c.id}">
                  ${c.enrolled ? 'ادخل الكورس' : 'تفاصيل والاشتراك'}
                </a>
              </div>
            </div>`;
            })
            .join('')}
        </div>
      </div>`
      )
      .join('')}`;
}

// ---------- صفحة الكورس ----------

async function renderCourse(id) {
  appEl.innerHTML = '<div class="loading">بنجهّز الكورس…</div>';
  let d;
  try {
    d = await api('/api/courses/' + encodeURIComponent(id));
  } catch (e) {
    appEl.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }
  state.payment = d.payment || state.payment;
  const { course, lessons, order } = d;
  const isEnrolled = course.enrolled;
  const price = money(course.price_cents, course.currency);

  const lessonsHtml = lessons.length
    ? lessons
        .map(
          (l, i) => `
      <div class="lesson ${l.locked ? 'locked' : ''}" data-lesson="${esc(l.id)}" data-locked="${l.locked ? '1' : '0'}">
        <div class="lesson-num">${i + 1}</div>
        <div class="lesson-title">${esc(l.title)}</div>
        ${l.locked ? '<span class="chip">مقفول</span>' : l.has_video ? '<span class="chip chip-green">تشغيل</span>' : '<span class="chip chip-gold">قريبًا</span>'}
      </div>`
        )
        .join('')
    : `<div class="empty">لسه مفيش دروس مضافة في الكورس ده.<br>قائمة الدروس هتظهر هنا أول ما تتضاف.</div>`;

  let actionHtml;
  if (isEnrolled) {
    actionHtml = `<div class="notice notice-ok">الكورس ده مفتوح على حسابك — كل الدروس متاحة.</div>`;
  } else if (order && order.status === 'pending') {
    actionHtml = `<div class="notice">طلبك على الكورس ده مستني المراجعة (${fmtDate(order.created_at)}). هيتفتح أول ما نراجع التحويل.</div>`;
  } else if (order && order.status === 'rejected') {
    actionHtml = `<div class="notice notice-red">الطلب اللي قبل كده اترفض. تقدر ترفع تحويل جديد من تحت.</div>`;
  } else {
    actionHtml = '';
  }

  const canSubscribe = !isEnrolled && !(order && order.status === 'pending');

  appEl.innerHTML = `
    <div class="crumbs"><a href="#/courses">الكورسات</a> / ${esc(course.grade)}</div>
    <div class="page-head">
      <span class="chip chip-gold">${esc(course.term)}</span>
      <h1>${esc(course.title)}</h1>
      <p class="sub">${lessons.length ? `${lessons.length} درس مسجّل` : 'الدروس هتتضاف قريبًا'} · ${price ? `<b>${price}</b>` : 'السعر بيتحدد قريبًا'}</p>
    </div>

    <div class="panel">
      <h2>دروس الكورس</h2>
      <div id="player-slot"></div>
      ${lessonsHtml}
    </div>

    ${actionHtml}

    ${
      canSubscribe
        ? `
    <div class="panel" id="subscribe">
      <h2>الاشتراك في الكورس</h2>
      ${
        state.user
          ? `
      <p class="meta" style="color:var(--muted);font-size:14.5px;margin:0 0 12px">
        حوّل المبلغ على فودافون كاش أو إنستاباي، وبعدها ارفع صورة التحويل هنا. أول ما نراجعها الكورس بيتفتح.
      </p>
      <div class="pay-grid">
        <div class="pay-box">
          <div class="label">فودافون كاش</div>
          <div class="value ${state.payment && state.payment.vodafone ? '' : 'missing'}">
            ${state.payment && state.payment.vodafone ? esc(state.payment.vodafone) : 'الرقم هيتحط هنا (لسه مستني الرقم من المدرّس)'}
          </div>
        </div>
        <div class="pay-box">
          <div class="label">إنستاباي</div>
          <div class="value ${state.payment && state.payment.instapay ? '' : 'missing'}">
            ${state.payment && state.payment.instapay ? esc(state.payment.instapay) : 'اسم الحساب هيتحط هنا (لسه مستني الاسم)'}
          </div>
        </div>
      </div>
      <form id="order-form">
        <div class="field">
          <label>حوّلت إزاي؟</label>
          <div class="radio-row">
            <label class="radio-card"><input type="radio" name="method" value="vodafone" checked> فودافون كاش</label>
            <label class="radio-card"><input type="radio" name="method" value="instapay"> إنستاباي</label>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="senderRef">الرقم أو الاسم اللي حوّلت منه</label>
            <input id="senderRef" name="senderRef" type="text" placeholder="مثال: 010xxxxxxxx أو اسم صاحب الحساب">
          </div>
          <div class="field">
            <label for="note">ملاحظة (اختياري)</label>
            <input id="note" name="note" type="text" placeholder="أي حاجة تحب تقولها">
          </div>
          <div class="field full">
            <label>صورة التحويل</label>
            <label class="file-drop" id="file-drop">
              <input id="proof" type="file" accept="image/*" required>
              <span id="file-text">اضغط واختار صورة التحويل (سكرين شوت أو صورة)</span>
              <img id="file-preview" class="preview" hidden alt="معاينة صورة التحويل">
            </label>
          </div>
        </div>
        <button class="btn btn-primary btn-block" type="submit" id="order-btn">ابعت الطلب</button>
      </form>`
          : `
      <div class="notice">سجّل دخولك أو اعمل حساب الأول، وبعدها تقدر ترفع صورة التحويل وتشترك.</div>
      <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">
        <a class="btn btn-primary" href="#/login" data-return>تسجيل دخول</a>
        <a class="btn btn-ghost" href="#/register" data-return>حساب جديد</a>
      </div>`
      }
    </div>`
        : ''
    }`;

  // فتح الدروس
  appEl.querySelectorAll('[data-lesson]').forEach((row) => {
    row.addEventListener('click', () => playLesson(row.dataset.lesson, row.dataset.locked === '1'));
  });

  appEl.querySelectorAll('[data-return]').forEach((a) => a.addEventListener('click', () => (returnTo = '#/course/' + course.id)));

  const form = document.getElementById('order-form');
  if (form) setupOrderForm(form, course);
}

async function playLesson(lessonId, locked) {
  if (locked) {
    toast('الدرس ده بعد تفعيل الكورس', true);
    return;
  }
  const slot = document.getElementById('player-slot');
  slot.innerHTML = '<div class="loading" style="padding:16px 0">بنجهّز الفيديو…</div>';
  try {
    const d = await api(`/api/lessons/${encodeURIComponent(lessonId)}/video`);
    if (d.type === 'youtube') {
      slot.innerHTML = `<div class="video-frame"><iframe src="${esc(d.embed)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
    } else {
      slot.innerHTML = `<video controls playsinline controlsList="nodownload" oncontextmenu="return false" src="${esc(d.url)}"></video>`;
    }
    slot.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (e) {
    slot.innerHTML = `<div class="notice notice-red">${esc(e.message)}</div>`;
  }
}

function setupOrderForm(form, course) {
  const fileInput = form.querySelector('#proof');
  const fileText = form.querySelector('#file-text');
  const preview = form.querySelector('#file-preview');
  const btn = form.querySelector('#order-btn');

  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      preview.src = reader.result;
      preview.hidden = false;
      fileText.textContent = 'تم اختيار الصورة — اضغط لتغييرها';
      fileText.parentElement.classList.add('has-file');
    };
    reader.readAsDataURL(f);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = fileInput.files && fileInput.files[0];
    if (!f) return toast('ارفع صورة التحويل الأول', true);
    btn.disabled = true;
    btn.textContent = 'بنرفع…';
    try {
      const proof = await compressImage(f);
      const method = form.querySelector('input[name=method]:checked').value;
      await api('/api/orders', {
        body: {
          courseId: course.id,
          method,
          senderRef: form.querySelector('#senderRef').value,
          note: form.querySelector('#note').value,
          proof,
        },
      });
      toast('وصلنا طلبك — مستني مراجعة التحويل');
      await loadSession();
      renderCourse(course.id);
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
      btn.textContent = 'ابعت الطلب';
    }
  });
}

function compressImage(file, maxW = 1280, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('مش عارفين نقرا الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الصورة مش مقروءة'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------- تسجيل الدخول / حساب جديد ----------

function renderLogin() {
  appEl.innerHTML = `
    <div class="auth-card">
      <h1>تسجيل الدخول</h1>
      <p class="sub">ادخل برقم موبايلك أو إيميلك.</p>
      <form id="login-form">
        <div class="field">
          <label for="identifier">رقم الموبايل أو الإيميل</label>
          <input id="identifier" type="text" autocomplete="username" required>
        </div>
        <div class="field">
          <label for="password">الباسورد</label>
          <input id="password" type="password" autocomplete="current-password" required>
        </div>
        <button class="btn btn-primary btn-block" type="submit">دخول</button>
      </form>
      <div class="auth-switch">معندكش حساب؟ <a href="#/register">اعمل حساب جديد</a></div>
    </div>`;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/login', {
        body: {
          identifier: document.getElementById('identifier').value,
          password: document.getElementById('password').value,
        },
      });
      await loadSession();
      const back = returnTo;
      returnTo = null;
      location.hash = back || '#/account';
      if (back) route();
    } catch (err) {
      toast(err.message, true);
    }
  });
}

function renderRegister() {
  appEl.innerHTML = `
    <div class="auth-card">
      <h1>حساب جديد</h1>
      <p class="sub">دقيقة واحدة وتقدر تشترك في الكورسات.</p>
      <form id="reg-form">
        <div class="field">
          <label for="name">الاسم</label>
          <input id="name" type="text" autocomplete="name" required>
        </div>
        <div class="field">
          <label for="phone">رقم الموبايل</label>
          <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" required>
        </div>
        <div class="field">
          <label for="email">الإيميل (اختياري)</label>
          <input id="email" type="email" autocomplete="email">
        </div>
        <div class="field">
          <label for="password">الباسورد</label>
          <input id="password" type="password" autocomplete="new-password" minlength="6" required>
          <div class="help">٦ حروف على الأقل.</div>
        </div>
        <button class="btn btn-primary btn-block" type="submit">اعمل الحساب</button>
      </form>
      <div class="auth-switch">عندك حساب؟ <a href="#/login">تسجيل الدخول</a></div>
    </div>`;

  document.getElementById('reg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/register', {
        body: {
          name: document.getElementById('name').value,
          phone: document.getElementById('phone').value,
          email: document.getElementById('email').value,
          password: document.getElementById('password').value,
        },
      });
      await loadSession();
      const back = returnTo;
      returnTo = null;
      location.hash = back || '#/account';
      if (back) route();
      toast('أهلاً بيك — حسابك جاهز');
    } catch (err) {
      toast(err.message, true);
    }
  });
}

// ---------- حسابي ----------

async function renderAccount() {
  if (!state.user) {
    returnTo = '#/account';
    appEl.innerHTML = `
      <div class="auth-card">
        <h1>حسابي</h1>
        <p class="sub">لازم تسجّل دخول الأول.</p>
        <a class="btn btn-primary btn-block" href="#/login" data-return>تسجيل دخول</a>
        <div class="auth-switch">معندكش حساب؟ <a href="#/register" data-return>اعمل حساب</a></div>
      </div>`;
    appEl.querySelectorAll('[data-return]').forEach((a) => a.addEventListener('click', () => (returnTo = '#/account')));
    return;
  }

  const d = await api('/api/me');
  state.myOrders = d.orders || [];
  state.enrollments = d.enrollments || [];
  const courses = (await api('/api/courses')).courses || [];
  const byId = new Map(courses.map((c) => [c.id, c]));

  appEl.innerHTML = `
    <div class="page-head">
      <h1>حسابي</h1>
      <p class="sub">${esc(state.user.name)} · ${esc(state.user.phone || state.user.email || '')}</p>
    </div>

    <div class="panel">
      <h2>كورساتي المفتوحة</h2>
      ${
        state.enrollments.length
          ? state.enrollments
              .map((id) => {
                const c = byId.get(id);
                return `<div class="lesson"><div class="lesson-num">✓</div><div class="lesson-title">${esc(c ? c.title : id)}</div><a class="btn btn-ghost btn-sm" href="#/course/${esc(id)}">ادخل</a></div>`;
              })
              .join('')
          : '<div class="empty">لسه مفيش كورس مفتوح. اختار كورس من <a href="#/courses">الكورسات</a> وابعت التحويل.</div>'
      }
    </div>

    <div class="panel">
      <h2>طلباتي</h2>
      ${
        state.myOrders.length
          ? state.myOrders
              .map(
                (o) => `
        <div class="lesson">
          <div class="lesson-title">
            <div>${esc(o.course_title || o.course_id)}</div>
            <div class="meta" style="color:var(--muted);font-size:13px">${fmtDate(o.created_at)} · ${o.method === 'vodafone' ? 'فودافون كاش' : 'إنستاباي'}</div>
          </div>
          ${statusChip(o.status)}
        </div>`
              )
              .join('')
          : '<div class="empty">مفيش طلبات لسه.</div>'
      }
    </div>`;
}

// ---------- لوحة المدرّس ----------

async function renderAdmin() {
  if (!state.user) {
    returnTo = '#/admin';
    appEl.innerHTML = `
      <div class="auth-card">
        <h1>لوحة المدرّس</h1>
        <p class="sub">ادخل بحساب المدرّس عشان تشوف الطلبات وتوافق عليها.</p>
        <a class="btn btn-primary btn-block" href="#/login" data-return>تسجيل دخول</a>
      </div>`;
    appEl.querySelectorAll('[data-return]').forEach((a) => a.addEventListener('click', () => (returnTo = '#/admin')));
    return;
  }
  if (!state.user.is_admin) {
    appEl.innerHTML = `<div class="empty">الحساب ده مش حساب مدرّس. سجّل خروج وادخل بحساب المدرّس.</div>`;
    return;
  }

  appEl.innerHTML = '<div class="loading">بنجيب الطلبات…</div>';
  let d;
  try {
    d = await api('/api/orders');
  } catch (e) {
    appEl.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }
  const orders = d.orders || [];
  const counts = d.counts || {};
  const courses = (await api('/api/courses')).courses || [];

  appEl.innerHTML = `
    <div class="section-head" style="margin-top:0">
      <h2>طلبات الاشتراك</h2>
      <button class="btn btn-ghost btn-sm" id="refresh">تحديث</button>
    </div>
    <div class="stats">
      <div class="stat"><div class="n">${counts.pending || 0}</div><div class="l">مستني المراجعة</div></div>
      <div class="stat"><div class="n">${counts.approved || 0}</div><div class="l">متفعّل</div></div>
      <div class="stat"><div class="n">${counts.rejected || 0}</div><div class="l">مرفوض</div></div>
    </div>
    ${
      orders.length
        ? orders.map(orderCard).join('')
        : '<div class="empty">مفيش طلبات لسه.</div>'
    }

    <div class="panel" id="manager">
      <h2>الدروس والأسعار</h2>
      <div class="field">
        <label for="course-select">الكورس</label>
        <select id="course-select">
          ${courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')}
        </select>
      </div>
      <div id="course-manager"></div>
      <h2 style="margin-top:22px">أضف درس</h2>
      <form id="lesson-form">
        <div class="form-grid">
          <div class="field">
            <label for="lesson-title">اسم الدرس</label>
            <input id="lesson-title" type="text" placeholder="مثال: الدرس الأول — المفعول به" required>
          </div>
          <div class="field">
            <label for="lesson-url">رابط اليوتيوب (غير معلن)</label>
            <input id="lesson-url" type="text" placeholder="https://youtu.be/..." required>
          </div>
        </div>
        <button class="btn btn-primary" type="submit" id="lesson-btn">أضف الدرس</button>
      </form>
    </div>`;

  document.getElementById('refresh').addEventListener('click', renderAdmin);

  appEl.querySelectorAll('[data-proof]').forEach((img) => {
    img.addEventListener('click', () => {
      lightbox.querySelector('img').src = img.dataset.proof;
      lightbox.hidden = false;
    });
  });

  const select = document.getElementById('course-select');
  const manager = document.getElementById('course-manager');
  let currentCourse = courses[0] ? courses[0].id : null;

  async function loadManager() {
    if (!currentCourse) {
      manager.innerHTML = '<div class="empty">مفيش كورسات.</div>';
      return;
    }
    manager.innerHTML = '<div class="loading" style="padding:12px 0">بنجيب الدروس…</div>';
    const dd = await api('/api/courses/' + encodeURIComponent(currentCourse));
    const c = dd.course;
    const price = c.price_cents == null ? '' : (c.price_cents / 100);
    manager.innerHTML = `
      <div class="field">
        <label for="price-input">سعر الكورس (${esc(c.currency || 'EGP')})</label>
        <div style="display:flex;gap:8px">
          <input id="price-input" type="number" min="0" step="1" value="${price}" placeholder="مثال: 500">
          <button class="btn btn-ghost" type="button" id="save-price">حفظ</button>
        </div>
      </div>
      <div style="margin-top:6px">
        ${
          dd.lessons.length
            ? dd.lessons
                .map(
                  (l, i) => `<div class="lesson">
                    <div class="lesson-num">${i + 1}</div>
                    <div class="lesson-title">${esc(l.title)}</div>
                    <button class="btn btn-no btn-sm" type="button" data-del="${esc(l.id)}">مسح</button>
                  </div>`
                )
                .join('')
            : '<div class="empty">مفيش دروس في الكورس ده لسه.</div>'
        }
      </div>`;

    const saveBtn = document.getElementById('save-price');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const val = document.getElementById('price-input').value;
        try {
          await api(`/api/admin/courses/${encodeURIComponent(currentCourse)}/price`, { body: { price: val === '' ? null : Number(val) } });
          toast('السعر اتحفظ');
          loadManager();
        } catch (e) {
          toast(e.message, true);
        }
      });
    }
    manager.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('تمسح الدرس ده؟')) return;
        try {
          await api(`/api/admin/lessons/${encodeURIComponent(b.dataset.del)}/delete`, { body: {} });
          toast('الدرس اتمسح');
          loadManager();
        } catch (e) {
          toast(e.message, true);
        }
      });
    });
  }

  if (select) {
    select.addEventListener('change', () => {
      currentCourse = select.value;
      loadManager();
    });
    loadManager();
  }

  const lessonForm = document.getElementById('lesson-form');
  if (lessonForm) {
    lessonForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('lesson-btn');
      btn.disabled = true;
      btn.textContent = 'بنضيف…';
      try {
        await api('/api/admin/lessons', {
          body: {
            courseId: currentCourse,
            title: document.getElementById('lesson-title').value,
            youtubeUrl: document.getElementById('lesson-url').value,
          },
        });
        toast('الدرس اتضاف');
        lessonForm.reset();
        loadManager();
      } catch (err) {
        toast(err.message, true);
      }
      btn.disabled = false;
      btn.textContent = 'أضف الدرس';
    });
  }

  appEl.querySelectorAll('[data-decide]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.decide;
      const label = action === 'approve' ? 'تفتح الكورس للطالب؟' : 'ترفض الطلب؟';
      if (!confirm(label)) return;
      btn.disabled = true;
      try {
        await api(`/api/orders/${encodeURIComponent(id)}/decision`, { body: { action } });
        toast(action === 'approve' ? 'الكورس اتفتح للطالب' : 'الطلب اترفض');
        renderAdmin();
      } catch (e) {
        toast(e.message, true);
        btn.disabled = false;
      }
    });
  });
}

function orderCard(o) {
  return `
  <div class="order">
    <div class="order-body">
      <img class="proof-thumb" src="${esc(o.proof)}" data-proof="${esc(o.proof)}" alt="صورة التحويل">
      <div>
        <div class="order-title-row"><h3>${esc(o.course_title || o.course_id)}</h3>${statusChip(o.status)}</div>
        <div class="order-meta">
          <span>الطالب: <b>${esc(o.student_name)}</b></span>
          <span>${esc(o.student_phone || o.student_email || '')}</span>
          <span>${o.method === 'vodafone' ? 'فودافون كاش' : 'إنستاباي'} · ${fmtDate(o.created_at)}</span>
          ${o.sender_ref ? `<span>حوّل من: ${esc(o.sender_ref)}</span>` : ''}
          ${o.note ? `<span>ملاحظة: ${esc(o.note)}</span>` : ''}
        </div>
      </div>
    </div>
    <div class="order-head" style="flex-direction:column;align-items:stretch;gap:8px">
      ${
        o.status === 'pending'
          ? `<div class="order-actions">
               <button class="btn btn-ok btn-sm" data-decide="approve" data-id="${esc(o.id)}">موافقة</button>
               <button class="btn btn-no btn-sm" data-decide="reject" data-id="${esc(o.id)}">رفض</button>
             </div>`
          : ''
      }
    </div>
  </div>`;
}

// ---------- التوجيه ----------

async function route() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const path = hash.split('?')[0];
  renderChrome();
  try {
    if (path === '/' || path === '') return await renderHome();
    if (path === '/courses') return await renderCourses();
    if (path.startsWith('/course/')) return await renderCourse(decodeURIComponent(path.slice('/course/'.length)));
    if (path === '/login') return renderLogin();
    if (path === '/register') return renderRegister();
    if (path === '/account') return await renderAccount();
    if (path === '/admin') return await renderAdmin();
    appEl.innerHTML = '<div class="empty">الصفحة دي مش موجودة. <a href="#/">الرئيسية</a></div>';
  } catch (e) {
    appEl.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

lightbox.querySelector('.lightbox-x').addEventListener('click', () => (lightbox.hidden = true));
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) lightbox.hidden = true;
});

if (window.BAYAN_DEMO) document.getElementById('demo-strip').hidden = false;

window.addEventListener('hashchange', route);
loadSession().then(route);
