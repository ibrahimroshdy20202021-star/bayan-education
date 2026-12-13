// إعدادات الواجهة.
// - على استضافة ساكنة (GitHub Pages) أو ملف محلي: وضع تجريبي، البيانات على المتصفح بس.
// - على السيرفر (Cloudflare أو محلي): وضع حقيقي بكل حاجة.
// ?demo=1 بيجبر الوضع التجريبي في أي مكان (للتجربة).
const params = new URLSearchParams(location.search);
const staticHost = /\.github\.io$/.test(location.hostname) || location.protocol === 'file:';
window.BAYAN_DEMO = params.has('demo') || staticHost;
window.BAYAN_API = '';
