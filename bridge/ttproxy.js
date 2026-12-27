'use strict';

/* ==========================================================================
   وكيل تيك توك المحلي (ttproxy)
   --------------------------------------------------------------------------
   لماذا؟
   مكتبة tiktok-live-connector تقرأ صفحة @user/live لتستخرج معرّف الغرفة من
   SIGI_STATE. حين تُطلب الصفحة بترويسات المكتبة نفسها من عنوان مركز بيانات،
   تيك توك يردّ أحياناً بصفحة بلا SIGI_STATE (أو 403 على واجهة الـAPI).
   هنا نمرّر طلبات www.tiktok.com عبر الخادم نفسه بترويسات متصفح حقيقي،
   وهي الطريقة التي تعمل من معظم الشبكات. لا كوكيز ولا تسجيل دخول ولا بيانات
   حساب: نفس الصفحات العامة التي يراها أي زائر.

   المكتبة توجَّه إلى هذا الوكيل عبر TIKTOK_HOST_WEB / TIKTOK_HTTP_ORIGIN
   في connector.js، فتبقى بقية المنطق كما هي.
   ========================================================================== */

const https = require('https');

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FORWARD_HEADERS = {
  'User-Agent': BROWSER_UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://www.tiktok.com/',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Upgrade-Insecure-Requests': '1'
};

function shouldProxy(pathname) {
  return pathname.startsWith('/@') || pathname.startsWith('/api-live/') || pathname.startsWith('/api/');
}

function handle(req, res) {
  const target = 'https://www.tiktok.com' + req.url;
  let upstream;
  try {
    upstream = https.get(target, { headers: FORWARD_HEADERS }, (up) => {
      const headers = {
        'Content-Type': up.headers['content-type'] || 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      };
      res.writeHead(up.statusCode || 502, headers);
      up.pipe(res);
    });
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ ok: false, error: String(e.message || e) }));
  }
  upstream.setTimeout(20000, () => upstream.destroy(new Error('tiktok timeout')));
  upstream.on('error', (e) => {
    if (res.headersSent) return res.end();
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: String(e.message || e) }));
  });
}

module.exports = { handle, shouldProxy, BROWSER_UA };
