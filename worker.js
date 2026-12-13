// مدخل Cloudflare Worker — بيخدم الـ API والفيديو المحمي.
// الملفات الثابتة (public/) بتترفع لوحدها على Cloudflare Pages.

import { handle } from './api.js';

export default {
  async fetch(request, env) {
    return handle(request, env);
  },
};
