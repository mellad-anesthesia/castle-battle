/* ==========================================================================
   live-source.js — مصدر أحداث البث (نقطة التوصيل المستقبلية)
   --------------------------------------------------------------------------
   اللعبة لا تعرف من أين تأتي الأحداث. هي فقط تطلب "مصدر" يمدّ هذا الشكل:

       class MySource extends LiveSource {
         connect(api) { ... }   // api.join / api.gift / api.control
         disconnect() { ... }
       }

   الـ api الذي تسلّمه اللعبة للمصدر:
     api.join({ user, team })                 // مشاهد انضم لفريق (1 أو 2)
     api.gift({ user, giftId, coins, team })  // هدية وصلت من مشاهد
     api.control(cmd, payload)                // أوامر المذيع: startRound / endRound / setSpeed / setMapping / demo
     api.ready()                              // اختياري: المصدر جاهز

   المصادر الجاهزة هنا:
     • PanelSource  — يستقبل الأحداث من لوحة التحكم (panel.html) عبر BroadcastChannel.
     • DemoSource   — يولّد مشاهدين وهدايا وهمية تلقائياً (للتجربة والعرض).

   لربط تيك توك لاحقاً: اكتب TikTokSource extends LiveSource يفتح WebSocket إلى
   جسر محلي (bridge) يستخدم واجهة رسمية/مصرّح بها لحسابك، ويحوّل أحداث
   الانضمام والهدايا إلى api.join / api.gift. لا scraping ولا اختراق لتيك توك.
   ========================================================================== */
(function (global) {
  'use strict';

  const CHANNEL = 'tarikh-battle-v1';

  class LiveSource {
    constructor() { this.api = null; }
    /* eslint-disable-next-line no-unused-vars */
    connect(api) { throw new Error('LiveSource.connect() غير منفّذ'); }
    disconnect() {}
  }

  /* ---------------------------------------------------------------------
     المصدر الافتراضي: لوحة التحكم
     --------------------------------------------------------------------- */
  class PanelSource extends LiveSource {
    connect(api) {
      this.api = api;
      try {
        this.ch = new BroadcastChannel(CHANNEL);
      } catch (err) {
        console.warn('BroadcastChannel غير مدعوم', err);
        return;
      }
      this.ch.onmessage = (ev) => {
        const m = ev.data || {};
        if (m.t === 'join') api.join({ user: m.user, team: m.team });
        else if (m.t === 'gift') api.gift({ user: m.user, giftId: m.giftId, coins: m.coins, team: m.team });
        else if (m.t === 'control') api.control(m.cmd, m.payload || {});
      };
      // أخبر اللوحة أن اللعبة جاهزة (لإرسال جدول الهدايا الحالي)
      this.ch.postMessage({ t: 'hello' });
      api.ready && api.ready();
    }
    disconnect() { if (this.ch) this.ch.close(); }
  }

  /* ---------------------------------------------------------------------
     مصدر تجريبي: مشاهدون وهدايا وهمية
     --------------------------------------------------------------------- */
  const NAMES = ['أبو حسين', 'زينب', 'علي', 'كرار', 'نور', 'حيدر', 'مصطفى', 'سارة',
    'أمير', 'ليلى', 'يوسف', 'فاطمة', 'عباس', 'رقية', 'محمد', 'هدى', 'جعفر', 'آية'];

  class DemoSource extends LiveSource {
    constructor(opts = {}) { super(); this.fast = !!opts.fast; this.timers = []; }
    connect(api) {
      this.api = api;
      const fast = this.fast;
      this.timers.push(setInterval(() => {
        api.join({ user: NAMES[(Math.random() * NAMES.length) | 0], team: Math.random() < 0.5 ? 1 : 2 });
      }, fast ? 1200 : 3500));

      this.timers.push(setInterval(() => {
        const big = Math.random() < 0.12;
        api.gift({
          user: NAMES[(Math.random() * NAMES.length) | 0],
          giftId: big ? 'titan' : (Math.random() < 0.5 ? 'g100' : 'g500'),
          team: Math.random() < 0.5 ? 1 : 2
        });
      }, fast ? 900 : 2600));

      api.ready && api.ready();
    }
    disconnect() { this.timers.forEach(clearInterval); this.timers = []; }
  }

  global.TarikhLive = { LiveSource, PanelSource, DemoSource, CHANNEL, NAMES };
})(window);
