// بيانات البداية: الكورسات الثمانية اللي إبراهيم حددها + حساب المدرّس.
// مفيش أسماء دروس ولا أسعار ولا أرقام دفع — دي بتتحدد من لوحة الإدارة أو من متغيّرات البيئة.

export const COURSES = [
  { id: 'g9-t1', grade: 'الصف التاسع', term: 'الفصل الأول', sort: 10 },
  { id: 'g9-t2', grade: 'الصف التاسع', term: 'الفصل الثاني', sort: 20 },
  { id: 'g10-t1', grade: 'الصف العاشر', term: 'الفصل الأول', sort: 30 },
  { id: 'g10-t2', grade: 'الصف العاشر', term: 'الفصل الثاني', sort: 40 },
  { id: 'g11-t1', grade: 'الصف الحادي عشر', term: 'الفصل الأول', sort: 50 },
  { id: 'g11-t2', grade: 'الصف الحادي عشر', term: 'الفصل الثاني', sort: 60 },
  { id: 'g12-m1', grade: 'الصف الثاني عشر', term: 'منتصف الفصل الأول', sort: 70 },
  { id: 'g12-m2', grade: 'الصف الثاني عشر', term: 'منتصف الفصل الثاني', sort: 80 },
];

export async function seedCourses(DB) {
  for (const c of COURSES) {
    await DB.prepare(
      'INSERT OR IGNORE INTO courses (id, grade, term, title, subtitle, price_cents, currency, sort, is_test) VALUES (?,?,?,?,?,NULL,NULL,?,0)'
    )
      .bind(c.id, c.grade, c.term, `${c.grade} — ${c.term}`, null, c.sort)
      .run();
  }
}
