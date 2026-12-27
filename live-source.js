/* ==========================================================================
   live-source.js — مصدر أحداث البث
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

   المصادر:
     • PanelSource    — يستقبل الأحداث من لوحة التحكم (panel.html) عبر BroadcastChannel.
     • DemoSource     — يولّد مشاهدين وهدايا وهمية تلقائياً (للتجربة والعرض).
     • SupabaseSource — يستقبل أحداث البث الحقيقي من جدول live_events في Supabase
                        (يكتبه جسر صغير يقرأ غرفة تيك توك: مجلد bridge/).
     • MixSource      — يجمع أكثر من مصدر: اللوحة للتحكم + البث للجمهور.

   ملاحظة: SupabaseSource يقرأ فقط، بمفتاح publishable (anon). لا كتابة من المتصفح.
   ========================================================================== */
(function (global) {
  'use strict';

  const CHANNEL = 'tarikh-battle-v1';
  const SUPA_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';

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

  /* ---------------------------------------------------------------------
     مصدر البث الحقيقي: Supabase Realtime
     ---------------------------------------------------------------------
     يقرأ صفوفاً جديدة من live_events (يكتبها الجسر)، ويترجمها إلى
     انضمام/هدية. ويقرأ live_status ليعرف حالة الاتصال بغرفة تيك توك.
     --------------------------------------------------------------------- */
  function normalizeRoom(raw) {
    if (!raw) return '';
    let v = String(raw).trim();
    const fromUrl = v.match(/tiktok\.com\/@?([A-Za-z0-9._]+)/i);
    if (fromUrl) v = fromUrl[1];
    return v.replace(/^@+/, '').trim().toLowerCase();
  }

  let supaModule = null;
  function loadSupabase() {
    if (global.__supabaseFactory) return Promise.resolve(global.__supabaseFactory);
    if (supaModule) return Promise.resolve(supaModule);
    const url = global.__SUPA_CDN || SUPA_CDN;
    return import(/* webpackIgnore: true */ url).then((m) => {
      supaModule = m.createClient ? m : { createClient: m.default && m.default.createClient };
      return supaModule;
    });
  }

  const STALE_MS = 120000;   // حالة أقدم من دقيقتين = غير متصل

  class SupabaseSource extends LiveSource {
    constructor(opts = {}) {
      super();
      this.url = String(opts.url || '').replace(/\/+$/, '');
      this.key = opts.key || '';
      this.room = normalizeRoom(opts.room);
      this.mapping = opts.mapping || null;        // () => جدول الهدايا الحالي من اللوحة
      this.onStatus = opts.onStatus || null;      // (state, info) => void
      this.client = null;
      this.channel = null;
      this.cursor = 0;                            // آخر معرّف مقروء (لمنع تكرار القديم)
      this.seenStreaks = new Set();
      this.lastStatus = null;
      this.state = 'idle';
      this.timers = [];
    }

    status(state, info = {}) {
      this.state = state;
      if (this.onStatus) { try { this.onStatus(state, info); } catch (e) {} }
    }

    async connect(api) {
      this.api = api;
      if (!this.url || !this.key) { this.status('error', { message: 'رابط أو مفتاح Supabase ناقص' }); return; }
      if (!this.room) { this.status('error', { message: 'اسم حساب البث ناقص' }); return; }

      this.status('connecting', { message: 'جارٍ الاتصال…' });
      let mod;
      try {
        mod = await loadSupabase();
      } catch (err) {
        this.status('error', { message: 'تعذّر تحميل مكتبة Supabase (الإنترنت؟)' });
        return;
      }

      this.client = mod.createClient(this.url, this.key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });

      // نقطة البداية: آخر حدث موجود حتى لا تُعاد أحداث قديمة عند فتح الصفحة
      try {
        const res = await this.client.from('live_events').select('id').eq('room', this.room)
          .order('id', { ascending: false }).limit(1);
        if (!res.error && res.data && res.data.length) this.cursor = Number(res.data[0].id) || 0;
      } catch (e) { /* نكمل بدون نقطة بداية */ }

      const ch = this.client.channel('cb-live-' + this.room + '-' + Math.random().toString(36).slice(2, 8));
      ch.on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'live_events', filter: 'room=eq.' + this.room },
        (payload) => this.handleRow(payload && payload.new));
      ch.on('postgres_changes',
        { event: '*', schema: 'public', table: 'live_status', filter: 'room=eq.' + this.room },
        (payload) => this.handleStatus(payload && payload.new));

      ch.subscribe((st) => {
        if (st === 'SUBSCRIBED') {
          this.status('subscribed', { message: 'متصل بقاعدة الأحداث' });
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') {
          this.status('error', { message: 'انقطع الاتصال بقاعدة الأحداث' });
        } else if (st === 'CLOSED') {
          this.status('closed', {});
        }
      });
      this.channel = ch;

      // قراءة الحالة الحالية مرة واحدة (لو الجسر كتبها قبل ما نفتح الصفحة)
      try {
        const res = await this.client.from('live_status').select('*').eq('room', this.room).limit(1);
        if (!res.error && res.data && res.data.length) this.handleStatus(res.data[0]);
      } catch (e) { /* تجاهل */ }

      // مراقبة: إذا توقفت الحالة عن التحديث، نعتبرها غير متصلة
      this.timers.push(setInterval(() => this.checkStale(), 15000));
      api.ready && api.ready();
    }

    handleStatus(row) {
      if (!row) return;
      this.lastStatus = row;
      const age = Date.now() - new Date(row.updated_at || 0).getTime();
      const state = age > STALE_MS ? 'stale' : row.state;
      this.status(state, { message: row.message || '', viewers: row.viewers || 0, updated_at: row.updated_at });
    }

    checkStale() {
      if (!this.lastStatus) return;
      const age = Date.now() - new Date(this.lastStatus.updated_at || 0).getTime();
      if (age > STALE_MS && this.state !== 'stale') this.status('stale', { message: 'الجسر متوقف' });
    }

    /* مطابقة الهدية بجدول اللوحة: بالسعر أولاً، ثم بالمعرّف، ثم بالاسم، ثم أقرب سعر أقل */
    resolveGift(row) {
      const map = (typeof this.mapping === 'function' ? this.mapping() : this.mapping) || [];
      if (!map.length) return row.gift_id || 'rose';
      const coins = Number(row.coins) || 0;
      const exact = map.find((m) => Number(m.coins) === coins);
      if (exact) return exact.id;
      if (row.gift_id) {
        const byId = map.find((m) => m.id === row.gift_id);
        if (byId) return byId.id;
      }
      const gname = String(row.gift_name || '').trim().toLowerCase();
      if (gname) {
        const byName = map.find((m) => {
          const n = String(m.name || '').trim().toLowerCase();
          return n && (n === gname || n.indexOf(gname) >= 0 || gname.indexOf(n) >= 0);
        });
        if (byName) return byName.id;
      }
      let best = null;
      for (let i = 0; i < map.length; i++) {
        const c = Number(map[i].coins) || 0;
        if (c <= coins && (!best || c > (Number(best.coins) || 0))) best = map[i];
      }
      return best ? best.id : map[0].id;
    }

    handleRow(row) {
      if (!row || !this.api) return;
      const id = Number(row.id);
      if (Number.isFinite(id)) {
        if (id <= this.cursor) return;   // قديم أو مكرر
        this.cursor = id;
      }
      if (row.kind === 'join') {
        this.api.join({ user: row.user_name, team: row.team });
        return;
      }
      if (row.kind === 'gift') {
        if (row.streak_id) {
          if (this.seenStreaks.has(row.streak_id)) return;   // كومبو محسوب مسبقاً
          this.seenStreaks.add(row.streak_id);
          if (this.seenStreaks.size > 500) this.seenStreaks.clear();
        }
        this.api.gift({
          user: row.user_name,
          giftId: this.resolveGift(row),
          coins: Number(row.coins) || 0,
          team: row.team,
          count: Math.max(1, Number(row.repeat_count) || 1)
        });
      }
    }

    disconnect() {
      this.timers.forEach(clearInterval);
      this.timers = [];
      if (this.client && this.channel) { try { this.client.removeChannel(this.channel); } catch (e) {} }
      this.channel = null;
      this.client = null;
    }
  }

  /* ---------------------------------------------------------------------
     مصدر مركّب: يشغّل أكثر من مصدر في وقت واحد
     --------------------------------------------------------------------- */
  class MixSource extends LiveSource {
    constructor(list) { super(); this.sources = (list || []).filter(Boolean); }
    connect(api) {
      this.api = api;
      this.sources.forEach((s) => { try { s.connect(api); } catch (e) { /* مصدر واحد لا يوقف الباقي */ } });
      api.ready && api.ready();
    }
    add(src) {
      if (!src || this.sources.indexOf(src) >= 0) return src;
      this.sources.push(src);
      if (this.api) { try { src.connect(this.api); } catch (e) {} }
      return src;
    }
    remove(src) {
      const i = this.sources.indexOf(src);
      if (i >= 0) this.sources.splice(i, 1);
      if (src && src.disconnect) { try { src.disconnect(); } catch (e) {} }
    }
    find(type) { return this.sources.find((s) => s instanceof type) || null; }
    disconnect() {
      this.sources.forEach((s) => { if (s.disconnect) { try { s.disconnect(); } catch (e) {} } });
      this.sources = [];
    }
  }

  global.TarikhLive = {
    LiveSource, PanelSource, DemoSource, SupabaseSource, MixSource,
    CHANNEL, NAMES, SUPA_CDN, normalizeRoom, loadSupabase
  };
})(window);
