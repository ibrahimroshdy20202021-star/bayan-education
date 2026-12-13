// بيانات تجريبية للتجربة المحلية بس (مش بتتنفّذ على السيرفر الحقيقي).
// الاستخدام: PROOF_IMAGE=/tmp/receipt.png node server/seed-demo.js

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, randomHex } from './auth.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const db = new DatabaseSync(path.join(DATA, 'app.db'));

const proofPath = process.env.PROOF_IMAGE;
let proof = null;
if (proofPath && fs.existsSync(proofPath)) {
  proof = 'data:image/png;base64,' + fs.readFileSync(proofPath).toString('base64');
}

const nowISO = () => new Date().toISOString();

async function user(id, name, phone, password, isAdmin = 0) {
  const { salt, hash } = await hashPassword(password);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  db.prepare(
    'INSERT INTO users (id, name, phone, email, password_hash, password_salt, is_admin, created_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(id, name, phone, null, hash, salt, isAdmin, nowISO());
}

db.exec('DELETE FROM orders');
db.exec('DELETE FROM enrollments');
db.exec("DELETE FROM users WHERE is_admin = 0");

await user('u_s1', 'أحمد محمود', '01012345678', 'test1234');
await user('u_s2', 'منى سعيد', '01098765432', 'test1234');
await user('u_s3', 'كريم عبد الله', '01122334455', 'test1234');
await user('u_s4', 'ياسمين علي', '01233445566', 'test1234');

function order(id, userId, courseId, method, status, minutesAgo, senderRef, note) {
  db.prepare(
    'INSERT INTO orders (id, user_id, course_id, method, amount_cents, sender_ref, note, proof_data, status, created_at, decided_at) VALUES (?,?,?,?,NULL,?,?,?,?,?,?)'
  ).run(
    id,
    userId,
    courseId,
    method,
    senderRef,
    note,
    proof,
    status,
    new Date(Date.now() - minutesAgo * 60000).toISOString(),
    status === 'pending' ? null : new Date(Date.now() - (minutesAgo - 20) * 60000).toISOString()
  );
}

order('o_demo1', 'u_s1', 'g10-t1', 'vodafone', 'pending', 42, '01012345678', 'حوّلت النهاردة الصبح');
order('o_demo2', 'u_s3', 'g12-m1', 'instapay', 'pending', 180, 'karim.abdullah', 'إنستاباي من حسابي');
order('o_demo3', 'u_s2', 'g11-t1', 'vodafone', 'approved', 1500, '01098765432', null);

function enroll(id, userId, courseId, orderId) {
  db.prepare('INSERT OR IGNORE INTO enrollments (id, user_id, course_id, order_id, created_at) VALUES (?,?,?,?,?)').run(
    id,
    userId,
    courseId,
    orderId,
    nowISO()
  );
}

enroll('e_demo1', 'u_s2', 'g11-t1', 'o_demo3');
enroll('e_demo2', 'u_s2', 'test-demo', null); // كورس الاختبار بتاع حماية الفيديو

console.log('demo data ready');
