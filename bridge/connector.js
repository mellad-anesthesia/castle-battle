'use strict';

/* غلاف رقيق حول مكتبة tiktok-live-connector (MIT).
   الاتصال باسم المستخدم فقط — بلا باسورد، بلا كوكيز، بلا تسجيل دخول. */

function createConnection(username, { apiKey } = {}) {
  const lib = require('tiktok-live-connector');
  const { TikTokLiveConnection } = lib;
  // بدون مفتاح Euler لا فائدة من محاولة احتياطية ترد 401 — نوقفها لتسريع المحاولات
  if (!apiKey) {
    try { if (lib.RoomIdRouteConfig) lib.RoomIdRouteConfig.skipFetchRoomIdFromEulerRoute = true; } catch (e) { /* تجاهل */ }
  }
  const options = {
    processInitialData: false,   // لا نريد تعليقات قديمة عند الاتصال، فقط الجديد
    enableExtendedGiftInfo: true, // أسماء وأسعار الهدايا
    fetchRoomInfoOnConnect: true  // يفشل الاتصال إذا الحساب مو بالبث
  };
  if (apiKey) options.apiKey = apiKey;
  return new TikTokLiveConnection(username, options);
}

function isOfflineError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '');
  // المكتبة ترجع خطأً عاماً برسالة «The requested user isn't online :(»
  return name === 'UserOfflineError' ||
    /offline|isn't online|is not online|isn't live|is not live|not currently live/i.test(msg);
}

module.exports = { createConnection, isOfflineError };
