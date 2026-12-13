// مدخل Cloudflare Worker — بيخدم الـ API والفيديو المحمي، وبيسلّم ملفات الموقع نفسه.
import { handle } from './api.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
      return handle(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
