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
  const CMD_KEY = 'tarikh-battle:cmd:v1';
  const BEAT_KEY = 'tarikh-battle:beat:v1';
  const SEEN_KEY = 'tarikh-battle:seen:v1';

  class PanelSource extends LiveSource {
    connect(api) {
      this.api = api;
      const self = this;

      this.dispatch = function (m) {
        if (!m || !m.t) return;
        if (m.t === 'join') api.join({ user: m.user, team: m.team });
        else if (m.t === 'gift') api.gift({ user: m.user, giftId: m.giftId, coins: m.coins, team: m.team });
        else if (m.t === 'control') api.control(m.cmd, m.payload || {});
      };

      /* 1) القناة السريعة (إن كان المتصفح يدعمها) */
      try {
        this.ch = new BroadcastChannel(CHANNEL);
        this.ch.onmessage = (ev) => {
          const m = ev.data || {};
          // منع التنفيذ المزدوج: الأمر قد يصل من القناة ومن الطابور معاً
          if (m._seq) {
            if (m._seq <= self.lastSeq) return;
            self.lastSeq = m._seq;
            try { localStorage.setItem(SEEN_KEY, String(self.lastSeq)); } catch (e) {}
          }
          self.dispatch(m);
        };
      } catch (err) {
        this.ch = null;
      }

      /* 2) طابور الأوامر في localStorage — يغطي تبويباً في الخلفية أو متصفحاً
            لا يدعم BroadcastChannel. كل أمر له رقم تسلسلي، وننفّذ الجديد فقط. */
      this.lastSeq = 0;
      try { this.lastSeq = Number(localStorage.getItem(SEEN_KEY) || 0) || 0; } catch (e) {}
      this.pull = function () {
        let raw = null;
        try { raw = localStorage.getItem(CMD_KEY); } catch (e) { return; }
        if (!raw) return;
        let list = null;
        try { list = JSON.parse(raw); } catch (e) { return; }
        if (!list) return;
        if (!Array.isArray(list)) list = [list];   // توافق مع صيغة قديمة: أمر واحد
        for (let i = 0; i < list.length; i++) {
          const o = list[i];
          if (!o || !o.seq || o.seq <= self.lastSeq) continue;
          self.lastSeq = o.seq;
          if (o.ts && (Date.now() - o.ts) > 180000) continue;  // أقدم من 3 دقائق: تجاهل
          self.dispatch(o.msg);
        }
        try { localStorage.setItem(SEEN_KEY, String(self.lastSeq)); } catch (e) {}
      };

      /* 3) نبضة: تخبر اللوحة أن اللعبة مفتوحة فعلاً */
      this.beat = function () {
        try { localStorage.setItem(BEAT_KEY, String(Date.now())); } catch (e) {}
      };

      this.onStorage = (ev) => { if (!ev.key || ev.key === CMD_KEY) self.pull(); };
      this.onFocus = () => { self.pull(); self.beat(); };
      this.onVisible = () => { if (!document.hidden) { self.pull(); self.beat(); } };

      window.addEventListener('storage', this.onStorage);
      window.addEventListener('focus', this.onFocus);
      window.addEventListener('pageshow', this.onFocus);
      document.addEventListener('visibilitychange', this.onVisible);

      this.beatTimer = setInterval(this.beat, 1000);
      this.pullTimer = setInterval(this.pull, 400);
      this.beat();
      this.pull();

      if (this.ch) { try { this.ch.postMessage({ t: 'hello' }); } catch (e) {} }
      api.ready && api.ready();
    }
    disconnect() {
      if (this.ch) this.ch.close();
      clearInterval(this.beatTimer);
      clearInterval(this.pullTimer);
      window.removeEventListener('storage', this.onStorage);
      window.removeEventListener('focus', this.onFocus);
      window.removeEventListener('pageshow', this.onFocus);
      document.removeEventListener('visibilitychange', this.onVisible);
    }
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
