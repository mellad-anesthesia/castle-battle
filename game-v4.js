/* ==========================================================================
   game.js — معركة القلعة (Castle Battle) لمباشر تيك توك
   --------------------------------------------------------------------------
   بنية الملف:
     1) ثوابت وأنواع الوحدات وجدول الهدايا
     2) أدوات مساعدة + إدارة الصوت
     3) الحالة (State)
     4) منطق الجولة والقتال
     5) الرسم (خلفية، قلعتان، وحدات، مقذوفات، جزيئات)
     6) واجهة الشاشة (HUD، أزرار الهدايا، شاشة النتيجة)
     7) واجهة التحكم العامة Battle.* ونقطة توصيل المصدر attachSource()
   ========================================================================== */
(function () {
  'use strict';

  const W = 1080, H = 1920;

  /* ---------------------------------------------------------------- 1) ثوابت */
  const TEAMS = {
    1: { id: 1, name: 'الفريق 1', main: '#2fb85a', dark: '#12522a', light: '#8ff0b0', trim: '#d8ffe6' },
    2: { id: 2, name: 'الفريق 2', main: '#e2453b', dark: '#6f1712', light: '#ffb0a6', trim: '#ffe1dc' }
  };

  const FIELD = {
    horizon: 470,          // خط الأفق
    yNear: 1580,           // أقرب خط أرض
    yFar: 1060,            // أبعد خط تقف عليه الوحدات
    spawnX: { 1: 372, 2: 604 },
    gateX: { 1: 330, 2: 624 },   // خط مهاجمة القلعة المضادة
    castleX: { 1: 148, 2: 806 },
    castleBaseY: 1520,
    castleScale: 0.86
  };

  // أنواع الوحدات: كل نوع له شكل وسلوك مختلف
  const UNITS = {
    infantry: { key: 'infantry', name: 'جندي', hp: 520, dmg: 12, speed: 62, range: 46, cd: 0.55, scale: 1.08, castle: 1.6, kind: 'melee' },
    archer:   { key: 'archer',   name: 'رامي', hp: 260, dmg: 17, speed: 50, range: 300, cd: 1.45, scale: 1.02, castle: 0.8, kind: 'ranged', proj: 'arrow' },
    shield:   { key: 'shield',   name: 'مشاة بالدروع', hp: 1500, dmg: 20, speed: 42, range: 50, cd: 0.7, scale: 1.2, castle: 2.4, kind: 'melee' },
    siege:    { key: 'siege',    name: 'منجنيق', hp: 1100, dmg: 55, speed: 26, range: 340, cd: 3.2, scale: 1.05, castle: 4.0, kind: 'ranged', proj: 'boulder', splash: 85 },

    titan:    { key: 'titan',    name: 'تيتان', hp: 6500, dmg: 130, speed: 34, range: 76, cd: 0.85, scale: 1.62, castle: 9.0, kind: 'melee', splash: 100 }
  };

  const CASTLE_HP = 60000;

  const DEFAULT_GIFTS = [
    { id: 'rose',  icon: '🌹', name: 'وردة',           coins: 1,    unit: 'infantry', count: 8,  effect: 'none', strike: 'none' },
    { id: 'g100',  icon: '🎁', name: 'هدية 100',       coins: 100,  unit: 'infantry', count: 30, effect: 'none', strike: 'none' },
    { id: 'g200',  icon: '🏹', name: 'هدية 200',       coins: 200,  unit: 'archer',   count: 16, effect: 'none', strike: 'none' },
    { id: 'g500',  icon: '🛡️', name: 'هدية 500',       coins: 500,  unit: 'shield',   count: 14, effect: 'none', strike: 'none' },
    { id: 'g1000', icon: '🏰', name: 'هدية 1000',      coins: 1000, unit: 'siege',    count: 6,  effect: 'none', strike: 'none' },
    { id: 'titan', icon: '👑', name: 'تيتان 5000',     coins: 5000, unit: 'titan',    count: 1,  effect: 'none', strike: 'none' },
    { id: 'g3000', icon: '🚀', name: 'صاروخ باليستي', coins: 3000, unit: 'none', count: 0, effect: 'none', strike: 'missile' },
    { id: 'g2000', icon: '💥', name: 'قصف مدفعي', coins: 2000, unit: 'none', count: 0, effect: 'none', strike: 'artillery' },
    { id: 'g2500', icon: '🎆', name: 'رشقات صاروخية', coins: 2500, unit: 'none', count: 0, effect: 'none', strike: 'rockets' },
    { id: 'g3500', icon: '🛰️', name: 'صاروخ كروز', coins: 3500, unit: 'none', count: 0, effect: 'none', strike: 'cruise' },
    { id: 'g4000', icon: '✈️', name: 'طائرة مقاتلة', coins: 4000, unit: 'none', count: 0, effect: 'none', strike: 'jet' },
    { id: 'g4500', icon: '🚁', name: 'مروحية هجومية', coins: 4500, unit: 'none', count: 0, effect: 'none', strike: 'heli' },
    { id: 'g6000', icon: '🛩️', name: 'قاذفة ثقيلة', coins: 6000, unit: 'none', count: 0, effect: 'none', strike: 'bomber' },
    { id: 'g20000', icon: '☢️', name: 'ضربة نووية', coins: 20000, unit: 'none', count: 0, effect: 'none', strike: 'nuke' },
    { id: 'heal',  icon: '💚', name: 'علاج القلعة',    coins: 300,  unit: 'none',     count: 0,  effect: 'heal', strike: 'none' },
    { id: 'speed', icon: '⚡', name: 'سرعة الهجوم',    coins: 400,  unit: 'none',     count: 0,  effect: 'speed', strike: 'none' }
  ];

  /* ---- الضربات: مدفعية، صواريخ، طيران ---- */
  const STRIKES = {
    artillery: { key: 'artillery', name: 'قصف مدفعي',      icon: '💥', dmg: 320,  hits: 9, dur: 3.2, sfx: 'boom' },
    rockets:   { key: 'rockets',   name: 'رشقات صاروخية',  icon: '🎆', dmg: 380,  hits: 7, dur: 3.0, sfx: 'rocket' },
    missile:   { key: 'missile',   name: 'صاروخ أرض-أرض',  icon: '🚀', dmg: 2600, hits: 1, dur: 2.6, sfx: 'boom' },
    cruise:    { key: 'cruise',    name: 'صاروخ كروز',     icon: '🛰️', dmg: 1500, hits: 2, dur: 3.0, sfx: 'jet'  },
    jet:       { key: 'jet',       name: 'طائرة مقاتلة',   icon: '✈️', dmg: 480,  hits: 5, dur: 2.6, sfx: 'jet'  },
    bomber:    { key: 'bomber',    name: 'قاذفة ثقيلة',    icon: '🛩️', dmg: 620,  hits: 7, dur: 3.4, sfx: 'jet'  },
    heli:      { key: 'heli',      name: 'مروحية هجومية',  icon: '🚁', dmg: 420,  hits: 4, dur: 3.6, sfx: 'jet'  },
    nuke:      { key: 'nuke',      name: 'ضربة نووية',      icon: '☢️', dmg: 30000, hits: 1, dur: 5.2, sfx: 'boom' }
  };
  const STRIKE_CAP = 4;          // أقصى عدد ضربات متزامنة (حماية للأداء)
  const STRIKE_QUEUE_MAX = 8;

  const STORE_KEY = 'tarikh-battle:mapping:v2';

  /* ------------------------------------------------------- 2) أدوات مساعدة */
  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  function loadMapping() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) return arr;
      }
    } catch (e) { /* تجاهل */ }
    return DEFAULT_GIFTS.map((g) => ({ ...g }));
  }
  function saveMapping(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* تجاهل */ }
  }

  /* --------------------------------------------------------- إدارة الصوت */
  const Sfx = {
    ctx: null, buffers: {}, muted: false, last: {},
    /* موسيقى الخلفية: مقطع CC0 متكرّر بلا انقطاع، تحت المؤثرات */
    music: { buf: null, src: null, gain: null, loading: false, url: 'battle-loop.mp3', vol: 0.18 },
    files: { gift: 'sfx/gift.mp3', clash: 'sfx/clash.mp3', hit: 'sfx/hit.mp3', win: 'sfx/win.mp3', join: 'sfx/join.mp3', boom: 'sfx/boom.mp3', jet: 'sfx/jet.mp3', rocket: 'sfx/rocket.mp3' },
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.75;
      this.master.connect(this.ctx.destination);
      Object.keys(this.files).forEach((k) => this.load(k));
    },
    load(k) {
      fetch(this.files[k]).then((r) => r.arrayBuffer()).then((buf) => this.ctx.decodeAudioData(buf))
        .then((dec) => { this.buffers[k] = dec; }).catch(() => {});
    },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
    play(name, opts = {}) {
      if (!this.ctx || this.muted || !this.buffers[name]) return;
      const now = this.ctx.currentTime;
      const gap = opts.gap == null ? 0.06 : opts.gap;
      if (this.last[name] && now - this.last[name] < gap) return;
      this.last[name] = now;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name];
      const g = this.ctx.createGain();
      g.gain.value = opts.volume == null ? 0.7 : opts.volume;
      src.playbackRate.value = opts.rate || 1;
      src.connect(g); g.connect(this.master);
      src.start(now);
    },
    toggle() { this.muted = !this.muted; return this.muted; },
    setMuted(v) { this.muted = !!v; return this.muted; },
    /* خفض المؤثرات مؤقتاً أثناء نطق التعليق حتى لا يتصادم الصوتان */
    duck(factor) {
      if (!this.master) return;
      const f = factor == null ? 1 : factor;
      this.master.gain.value = 0.75 * f;
    },
    loadMusic() {
      if (!this.ctx || this.music.buf || this.music.loading) return;
      this.music.loading = true;
      fetch(this.music.url)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx.decodeAudioData(b))
        .then((dec) => { this.music.buf = dec; this.music.loading = false; this.startMusic(); })
        .catch(() => { this.music.loading = false; });
    },
    startMusic() {
      if (!this.ctx || !this.music.buf || this.music.src) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.music.buf;
      src.loop = true;                       /* تكرار بلا فجوة */
      const g = this.ctx.createGain();
      g.gain.value = this.music.vol;
      src.connect(g); g.connect(this.master);
      src.onended = () => { this.music.src = null; this.music.gain = null; this.startMusic(); };
      try { src.start(0); } catch (e) { return; }
      this.music.src = src;
      this.music.gain = g;
    },
    /* الموسيقى لا تسكت: أعِد التشغيل إن توقّفت أو عُلّق السياق */
    keepMusic() {
      if (!this.ctx) return;
      if (this.ctx.state !== 'running') this.ctx.resume();
      if (!this.music.buf) this.loadMusic();
      if (!this.music.src) this.startMusic();
    }
  };

  /* ------------------------------------------------------------ 3) الحالة */
  const state = {
    phase: 'idle',          // idle | countdown | running | result
    roundLength: 180,
    timeLeft: 0,
    countdown: 0,
    speed: 1,
    mapping: loadMapping(),
    teams: {
      1: { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 },
      2: { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 }
    },
    units: [],
    spawnQueue: [],
    projectiles: [],
    strikes: [],
    strikeQueue: [],
    craters: [],
    flash: 0,
    particles: [],
    floaters: [],
    feed: [],
    time: 0,
    nextId: 1,
    result: null,
    resultTimer: 0,
    shake: 0
  };
  const now = () => performance.now() / 1000;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  /* ---- ناقل أحداث للتعليق المباشر (commentary.js) ---- */
  const eventSinks = [];
  function emit(type, data) {
    for (let i = 0; i < eventSinks.length; i++) {
      try { eventSinks[i](type, data); } catch (e) { /* لا نوقف اللعبة بسبب التعليق */ }
    }
  }

  /* ------------------------------------------------- 4) الجولة والقتال */
  const grid = new Map();

  function feed(text, team) {
    state.feed.unshift({ text, team: team || 0, t: state.time });
    if (state.feed.length > 4) state.feed.pop();
    renderFeed();
  }

  function spawnUnits(team, typeKey, count, owner) {
    const def = UNITS[typeKey];
    if (!def) return;
    const n = clamp(count | 0, 1, 220);
    const gap = n > 40 ? 0.012 : 0.05;
    for (let i = 0; i < n; i++) {
      state.spawnQueue.push({ team, type: typeKey, owner, at: state.time + i * gap });
    }
  }

  function pumpSpawns() {
    const q = state.spawnQueue;
    for (let i = q.length - 1; i >= 0; i--) {
      if (q[i].at > state.time) continue;
      const s0 = q[i];
      q.splice(i, 1);
      if (state.units.length > 900) continue;
      const def = UNITS[s0.type];
      if (!def) continue;
      const y = rand(FIELD.yFar, FIELD.yNear);
      const depth = (y - FIELD.yFar) / (FIELD.yNear - FIELD.yFar);
      state.units.push({
        id: state.nextId++,
        team: s0.team,
        type: s0.type,
        def,
        x: FIELD.spawnX[s0.team] + rand(-70, 70),
        y,
        hp: def.hp,
        maxHp: def.hp,
        scale: def.scale * (0.82 + depth * 0.42) * 1.15,
        dir: s0.team === 1 ? 1 : -1,
        phase: Math.random() * Math.PI * 2,
        cd: rand(0, def.cd),
        target: null,
        checkIn: rand(0, 0.3),
        jitter: rand(-95, 45),
        owner: s0.owner || null,
        labelT: s0.owner ? 6.5 : 0,
        dying: 0,
        hitT: 0,
        moving: true
      });
    }
  }

  function recordSupporter(team, user, coins) {
    if (!user) return;
    /* المشاهد فريق واحد فقط: آخر فريق اختاره هو فريقه */
    const other = team === 1 ? 2 : 1;
    state.teams[other].supporters.delete(user);
    const m = state.teams[team].supporters;
    m.set(user, (m.get(user) || 0) + (coins || 0));
  }

  function topSupporter(team) {
    let best = null, bestC = -1;
    state.teams[team].supporters.forEach((c, u) => { if (c > bestC) { bestC = c; best = u; } });
    return best ? { user: best, coins: bestC } : null;
  }

  function floatText(x, y, text, color, size) {
    state.floaters.push({ x, y, text, color: color || '#fff', size: size || 26, life: 1.1, max: 1.1 });
    if (state.floaters.length > 40) state.floaters.shift();
  }

  function burst(x, y, n, color, spread, size) {
    for (let i = 0; i < n; i++) {
      if (state.particles.length > 420) break;
      const a = rand(0, Math.PI * 2), sp = rand(30, spread || 160);
      state.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: rand(0.3, 0.75), max: 0.75, color, size: size || rand(2, 5), grav: 220
      });
    }
  }

  function scorch(x, y, r) {
    state.craters.push({ x, y: Math.min(FIELD.yNear + 40, y), r, a: rand(0.45, 0.75) });
    if (state.craters.length > 40) state.craters.shift();
  }

  /* ================= 4.5) نظام الضربات: مدفعية، صواريخ، طيران ============ */
  const strikeSprites = {};
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  let overlayCanvas = null;
  function buildOverlay() {
    const c = mkCanvas(W, H), g = c.getContext('2d');
    // دخان/ضباب أفقي خفيف
    for (let i = 0; i < 5; i++) {
      const gr = g.createLinearGradient(0, 480 + i * 170, 0, 620 + i * 170);
      gr.addColorStop(0, 'rgba(150,135,115,0)');
      gr.addColorStop(0.5, 'rgba(150,135,115,.05)');
      gr.addColorStop(1, 'rgba(150,135,115,0)');
      g.fillStyle = gr;
      g.fillRect(0, 480 + i * 170, W, 140);
    }
    // تعتيم الحواف (vignette)
    const v = g.createRadialGradient(W / 2, H * 0.44, 300, W / 2, H * 0.44, 1150);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(0.62, 'rgba(0,0,0,.2)');
    v.addColorStop(1, 'rgba(0,0,0,.66)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    overlayCanvas = c;
  }

  function buildStrikeSprites() {
    /* صاروخ أرض-أرض (يشير للأعلى) */
    (() => {
      const c = mkCanvas(40, 100), g = c.getContext('2d');
      g.fillStyle = '#eef3f8';
      g.beginPath(); g.moveTo(20, 2); g.quadraticCurveTo(34, 34, 30, 70); g.lineTo(10, 70);
      g.quadraticCurveTo(6, 34, 20, 2); g.fill();
      g.fillStyle = '#e2453b';
      g.beginPath(); g.moveTo(20, 2); g.quadraticCurveTo(31, 20, 28, 34); g.lineTo(12, 34);
      g.quadraticCurveTo(9, 20, 20, 2); g.fill();
      g.fillStyle = '#9fb0c4';
      g.beginPath(); g.moveTo(10, 58); g.lineTo(1, 82); g.lineTo(12, 74); g.fill();
      g.beginPath(); g.moveTo(30, 58); g.lineTo(39, 82); g.lineTo(28, 74); g.fill();
      g.fillStyle = 'rgba(20,30,45,.35)'; g.fillRect(12, 44, 16, 5);
      strikeSprites.missile = c;
    })();

    /* صاروخ كروز */
    (() => {
      const c = mkCanvas(80, 26), g = c.getContext('2d');
      g.fillStyle = '#dfe8f2';
      g.beginPath(); g.moveTo(76, 13); g.quadraticCurveTo(60, 4, 24, 6); g.lineTo(24, 20);
      g.quadraticCurveTo(60, 22, 76, 13); g.fill();
      g.fillStyle = '#8fa3b8';
      g.beginPath(); g.moveTo(26, 6); g.lineTo(6, 1); g.lineTo(6, 12); g.fill();
      g.beginPath(); g.moveTo(30, 20); g.lineTo(20, 26); g.lineTo(34, 24); g.fill();
      g.fillStyle = '#e2453b'; g.fillRect(66, 9, 8, 8);
      g.fillStyle = 'rgba(20,30,45,.25)'; g.fillRect(34, 10, 18, 3);
      strikeSprites.cruise = c;
    })();

    /* طائرة مقاتلة */
    (() => {
      const c = mkCanvas(180, 80), g = c.getContext('2d');
      g.fillStyle = '#6f8194';
      g.beginPath(); g.moveTo(30, 40); g.lineTo(4, 74); g.lineTo(24, 74); g.lineTo(58, 42); g.fill();
      g.fillStyle = '#8496a9';
      g.beginPath(); g.moveTo(70, 40); g.lineTo(48, 12); g.lineTo(70, 12); g.lineTo(96, 40); g.fill();
      g.fillStyle = '#a9b9c9';
      g.beginPath(); g.moveTo(176, 40); g.quadraticCurveTo(120, 22, 40, 30); g.lineTo(40, 52);
      g.quadraticCurveTo(120, 58, 176, 40); g.fill();
      g.fillStyle = '#33506f';
      g.beginPath(); g.ellipse(112, 31, 18, 9, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#94a6b8';
      g.beginPath(); g.moveTo(40, 30); g.lineTo(22, 14); g.lineTo(34, 34); g.fill();
      g.fillStyle = 'rgba(255,150,60,.9)';
      g.beginPath(); g.moveTo(40, 41); g.lineTo(16, 33); g.lineTo(16, 49); g.fill();
      strikeSprites.jet = c;
    })();

    /* قاذفة ثقيلة */
    (() => {
      const c = mkCanvas(240, 96), g = c.getContext('2d');
      g.fillStyle = '#5f7080';
      g.beginPath(); g.moveTo(120, 48); g.lineTo(40, 90); g.lineTo(96, 90); g.lineTo(150, 50); g.fill();
      g.fillStyle = '#6f8090';
      g.beginPath(); g.moveTo(120, 46); g.lineTo(70, 8); g.lineTo(120, 8); g.lineTo(160, 46); g.fill();
      g.fillStyle = '#93a3b3';
      g.beginPath(); g.moveTo(236, 48); g.quadraticCurveTo(160, 26, 46, 34); g.lineTo(46, 62);
      g.quadraticCurveTo(160, 70, 236, 48); g.fill();
      g.fillStyle = '#4d5c6b';
      [70, 108, 150, 190].forEach((x) => { g.fillRect(x, 58, 22, 10); });
      g.fillStyle = '#33506f';
      g.beginPath(); g.ellipse(206, 40, 16, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,150,60,.75)';
      g.beginPath(); g.moveTo(46, 48); g.lineTo(26, 40); g.lineTo(26, 56); g.fill();
      strikeSprites.bomber = c;
    })();

    /* مروحية هجومية */
    (() => {
      const c = mkCanvas(170, 84), g = c.getContext('2d');
      g.fillStyle = '#5c6b57'; g.fillRect(20, 44, 70, 8);
      g.beginPath(); g.moveTo(20, 40); g.lineTo(6, 28); g.lineTo(6, 56); g.fill();
      g.fillStyle = '#71805f';
      g.beginPath(); g.ellipse(112, 50, 40, 20, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#2f4658';
      g.beginPath(); g.ellipse(140, 44, 16, 11, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3d4a3c'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(88, 68); g.lineTo(140, 68); g.stroke();
      g.fillStyle = '#3a4148';
      g.fillRect(96, 58, 30, 8);
      g.fillStyle = '#e2453b'; g.fillRect(124, 58, 6, 8);
      strikeSprites.heli = c;
    })();

    /* قنبلة */
    (() => {
      const c = mkCanvas(22, 40), g = c.getContext('2d');
      g.fillStyle = '#3b4550';
      g.beginPath(); g.ellipse(11, 18, 7, 14, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#5c6b78';
      g.beginPath(); g.moveTo(4, 26); g.lineTo(0, 38); g.lineTo(9, 31); g.fill();
      g.beginPath(); g.moveTo(18, 26); g.lineTo(22, 38); g.lineTo(13, 31); g.fill();
      strikeSprites.bomb = c;
    })();

    /* سحابة الفطر النووي */
    (() => {
      const c = mkCanvas(400, 480), g = c.getContext('2d');
      // ساق
      const stem = g.createLinearGradient(140, 0, 260, 0);
      stem.addColorStop(0, '#4a423a');
      stem.addColorStop(0.35, '#8b7f70');
      stem.addColorStop(0.55, '#a39584');
      stem.addColorStop(1, '#4a423a');
      g.fillStyle = stem;
      g.beginPath();
      g.moveTo(158, 470); g.quadraticCurveTo(140, 330, 172, 250);
      g.lineTo(228, 250); g.quadraticCurveTo(260, 330, 242, 470);
      g.closePath(); g.fill();
      // قبعة
      const cap = g.createRadialGradient(200, 150, 20, 200, 180, 200);
      cap.addColorStop(0, '#ffd88f');
      cap.addColorStop(0.3, '#f0a14e');
      cap.addColorStop(0.62, '#8d6a52');
      cap.addColorStop(0.88, '#4f4238');
      cap.addColorStop(1, 'rgba(60,52,46,0)');
      g.fillStyle = cap;
      g.beginPath(); g.ellipse(200, 180, 175, 130, 0, 0, Math.PI * 2); g.fill();
      // حواف مضيئة
      g.globalAlpha = 0.9;
      g.fillStyle = '#ffb347';
      g.beginPath(); g.ellipse(200, 226, 150, 30, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      g.fillStyle = '#5a4d43';
      [[70, 150, 46], [330, 150, 46], [110, 96, 34], [290, 96, 34], [200, 60, 40]].forEach(([x, y, r]) => {
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      });
      strikeSprites.mush = c;
    })();

    /* قذيفة مدفعية */
    (() => {
      const c = mkCanvas(16, 16), g = c.getContext('2d');
      g.fillStyle = '#2f3742'; g.beginPath(); g.arc(8, 8, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,190,90,.95)'; g.beginPath(); g.arc(6, 6, 2.4, 0, Math.PI * 2); g.fill();
      strikeSprites.shell = c;
    })();
  }

  const bez2 = (a, b, c, t) => {
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * b.x + t * t * c.x, y: u * u * a.y + 2 * u * t * b.y + t * t * c.y };
  };

  function strikeImpact(s, x, y, dmg, big) {
    burst(x, y, big ? 24 : 9, '#ffb347', big ? 300 : 150, big ? 7 : 4);
    burst(x, y, big ? 8 : 3, '#ffe9b8', big ? 220 : 110, big ? 5 : 3);
    scorch(x, y, big ? 130 : 70);
    floatText(x, y - 40, '-' + fmt(dmg), s.target === 1 ? '#ffb0a6' : '#8ff0b0', big ? 46 : 30);
    castleDamage(s.target, dmg);
    Sfx.play(big ? 'boom' : 'hit', { volume: big ? 0.85 : 0.35, rate: big ? 1 : 1.25, gap: 0.12 });
    if (big) { state.shake = Math.min(14, state.shake + 7); state.flash = 0.45; }
    emit('impact', { target: s.target, kind: s.kind, dmg: dmg, big: !!big });
  }

  function nukeBlast(s) {
    const cx = FIELD.castleX[s.target];
    const cy = FIELD.castleBaseY - 140;
    const R = 580;
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.dying) continue;
      const dx = u.x - cx, dy = u.y - cy;
      if (dx * dx + dy * dy < R * R) { u.hp = 0; u.dying = 0.6; }
    }
    state.flash = 1.5;
    state.shake = 20;
    scorch(cx, FIELD.castleBaseY - 30, 200);
    scorch(cx - 150, FIELD.castleBaseY + 10, 120);
    scorch(cx + 150, FIELD.castleBaseY + 10, 120);
    floatText(W / 2, 720, 'ضربة نووية!', '#fff3d0', 60);
    Sfx.play('boom', { volume: 1, rate: 0.72, gap: 0 });
    castleDamage(s.target, STRIKES.nuke.dmg);
  }

  function launchStrike(team, kind) {
    const def = STRIKES[kind];
    if (!def) return false;
    const t = team === 2 ? 2 : 1;
    if (state.phase !== 'running' && state.phase !== 'result') return false;
    if (kind === 'nuke' && state.strikes.some((x) => x.kind === 'nuke')) {
      if (state.strikeQueue.length < STRIKE_QUEUE_MAX) state.strikeQueue.push({ team: t, kind });
      return true;
    }
    if (state.strikes.length >= STRIKE_CAP) {
      if (state.strikeQueue.length >= STRIKE_QUEUE_MAX) return false;
      state.strikeQueue.push({ team: t, kind });
      feed(def.icon + ' ' + def.name + ' بالطابور — الميدان مشغول', t);
      return true;
    }
    state.strikes.push({
      kind, team: t, target: t === 1 ? 2 : 1, t: 0, dead: false,
      items: [], trail: [], fired: 0, nextFire: 0, hit: false, dir: t === 1 ? 1 : -1
    });
    feed(def.icon + ' ' + def.name + ' — ' + TEAMS[t].name, t);
    Sfx.play(def.sfx, { volume: def.sfx === 'jet' ? 0.5 : 0.65, gap: 0.35 });
    emit('strike', { team: t, kind: kind });
    return true;
  }

  function dropBomb(s, fromX, fromY, spreadX) {
    const tx = FIELD.castleX[s.target] + rand(-spreadX, spreadX);
    const ty = FIELD.castleBaseY - rand(140, 430);
    s.items.push({ kind: 'bomb', x0: fromX, y0: fromY, x1: tx, y1: ty, t: 0, dur: rand(0.5, 0.7), arc: rand(30, 90), dmg: STRIKES[s.kind].dmg });
  }

  function fireShell(s, fromX, fromY) {
    const tx = FIELD.castleX[s.target] + rand(-130, 130);
    const ty = FIELD.castleBaseY - rand(140, 470);
    s.items.push({ kind: 'shell', x0: fromX, y0: fromY, x1: tx, y1: ty, t: 0, dur: rand(1.0, 1.25), arc: rand(220, 330), dmg: STRIKES[s.kind].dmg });
  }

  function fireRocket(s, fromX, fromY) {
    const tx = FIELD.castleX[s.target] + rand(-100, 100);
    const ty = FIELD.castleBaseY - rand(150, 420);
    s.items.push({ kind: 'shell', x0: fromX, y0: fromY, x1: tx, y1: ty, t: 0, dur: 0.4, arc: 40, dmg: STRIKES[s.kind].dmg, rocket: true });
  }

  function updateStrikes(dt) {
    const list = state.strikes;
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      s.t += dt;
      const def = STRIKES[s.kind];
      const cx = FIELD.castleX[s.target];
      const cy = FIELD.castleBaseY - 300;

      if (s.kind === 'missile') {
        const D = 1.55;
        const p = clamp(s.t / D, 0, 1);
        const A = { x: FIELD.castleX[s.team] + s.dir * 50, y: FIELD.castleBaseY - 500 };
        const B = { x: W / 2 + s.dir * 200, y: 90 };
        const C = { x: cx, y: cy - 60 };
        const pos = bez2(A, B, C, p);
        const nxt = bez2(A, B, C, Math.min(1, p + 0.02));
        s.pos = pos;
        s.angle = Math.atan2(nxt.y - pos.y, nxt.x - pos.x) + Math.PI / 2;
        s.trail.push({ x: pos.x, y: pos.y, life: 0.55 });
        if (s.trail.length > 14) s.trail.shift();
        if (p >= 1 && !s.hit) { s.hit = true; strikeImpact(s, C.x, C.y + 40, def.dmg, true); }
        if (s.t > D + 0.6) s.dead = true;
      } else if (s.kind === 'cruise') {
        for (let k = 0; k < def.hits; k++) {
          const launch = k * 0.4;
          const q = (s.t - launch) / 1.5;
          if (q < 0) continue;
          const p = clamp(q, 0, 1);
          const sx = s.team === 1 ? -160 : W + 160;
          const ex = cx + s.dir * (-60 + k * 120);
          const x = sx + (ex - sx) * p;
          const y = (620 + k * 120) + Math.sin(p * Math.PI) * 40 + (cy - 620 - k * 120) * p * p;
          if (!s.firedPos) s.firedPos = {};
          s.firedPos[k] = { x, y };
          if (q >= 1) {
            if (!s.hitList) s.hitList = {};
            if (!s.hitList[k]) { s.hitList[k] = true; strikeImpact(s, ex, cy - 40, def.dmg, false); }
          }
        }
        if (s.t > 2.6) s.dead = true;
      } else if (s.kind === 'nuke') {
        const D = 1.7;
        const p = clamp(s.t / D, 0, 1);
        const C = { x: FIELD.castleX[s.target], y: FIELD.castleBaseY - 280 };
        s.pos = { x: C.x + Math.sin(s.t * 2.5) * 5, y: -140 + (C.y + 140) * (p * p) };
        s.angle = 0;
        if (p >= 1 && !s.hit) { s.hit = true; nukeBlast(s); }
        if (s.hit) { s.shock = (s.shock || 0) + dt; s.mush = (s.mush || 0) + dt; }
        if (s.t > D + 3.6) s.dead = true;
      } else if (s.kind === 'rockets') {
        s.nextFire -= dt;
        if (s.fired < def.hits && s.nextFire <= 0) {
          s.nextFire = 0.17;
          s.fired++;
          const sx = s.team === 1 ? -50 : W + 50;
          const sy = 900 + rand(-70, 70);
          const tx = FIELD.castleX[s.target] + rand(-120, 120);
          const ty = FIELD.castleBaseY - rand(140, 470);
          s.items.push({ kind: 'shell', x0: sx, y0: sy, x1: tx, y1: ty, t: 0, dur: 0.55, arc: 70, dmg: def.dmg, rocket: true });
          Sfx.play('rocket', { volume: 0.4, gap: 0.12 });
        }
        if (s.fired >= def.hits && s.items.length === 0 && s.t > 1.6) s.dead = true;
      } else if (s.kind === 'artillery') {
        s.nextFire -= dt;
        if (s.fired < def.hits && s.nextFire <= 0) {
          s.nextFire = 0.13;
          s.fired++;
          const mx = FIELD.castleX[s.team] + s.dir * -70 + rand(-40, 40);
          const my = FIELD.castleBaseY - 430;
          burst(mx, my, 3, '#ffd08a', 50, 3);
          fireShell(s, mx, my);
        }
        if (s.fired >= def.hits && s.items.length === 0 && s.t > 1.2) s.dead = true;
      } else if (s.kind === 'jet' || s.kind === 'bomber') {
        const slow = s.kind === 'bomber';
        const D = slow ? 2.9 : 2.0;
        const p = clamp(s.t / D, 0, 1);
        const sx = s.team === 1 ? -220 : W + 220;
        const ex = s.team === 1 ? W + 220 : -220;
        const x = sx + (ex - sx) * p;
        const y = (slow ? 880 : 760) + Math.sin(s.t * 2.2) * 6;
        s.pos = { x, y };
        s.angle = s.team === 1 ? 0 : Math.PI;
        const overCastle = Math.abs(x - cx) < (slow ? 210 : 150);
        if (overCastle && s.fired < def.hits && s.t > s.nextFire) {
          s.nextFire = s.t + (slow ? 0.14 : 0.11);
          s.fired++;
          dropBomb(s, x, y + 16, slow ? 150 : 110);
        }
        if (p >= 1 && s.fired >= def.hits && s.items.length === 0) s.dead = true;
        if (p >= 1 && s.t > D + 1.4) s.dead = true;
      } else if (s.kind === 'heli') {
        const enter = 1.1, hover = 1.9;
        if (s.t < enter) {
          const p = s.t / enter;
          const sx = s.team === 1 ? -220 : W + 220;
          const hx = cx + s.dir * -230;
          s.pos = { x: sx + (hx - sx) * p, y: 980 - Math.sin(p * Math.PI) * 40 };
          s.angle = s.dir > 0 ? 0 : Math.PI;
        } else if (s.t < enter + hover) {
          s.pos = { x: cx + s.dir * -230, y: 980 + Math.sin(s.t * 3) * 10 };
          s.angle = 0;
          s.nextFire -= dt;
          if (s.fired < def.hits && s.nextFire <= 0) {
            s.nextFire = 0.3;
            s.fired++;
            burst(s.pos.x + 30, s.pos.y + 10, 3, '#ffd08a', 40, 3);
            fireRocket(s, s.pos.x + 34, s.pos.y + 10);
          }
        } else {
          const p = clamp((s.t - enter - hover) / 1.1, 0, 1);
          const sx = cx + s.dir * -230;
          const ex = s.team === 1 ? W + 240 : -240;
          s.pos = { x: sx + (ex - sx) * p, y: 980 - p * 120 };
          s.angle = s.dir > 0 ? 0 : Math.PI;
          if (p >= 1) s.dead = true;
        }
      }

      /* المقذوفات الصغيرة */
      for (let j = s.items.length - 1; j >= 0; j--) {
        const it = s.items[j];
        it.t += dt;
        const p = clamp(it.t / it.dur, 0, 1);
        it.x = it.x0 + (it.x1 - it.x0) * p;
        it.y = it.y0 + (it.y1 - it.y0) * p - Math.sin(p * Math.PI) * it.arc;
        it.ang = Math.atan2(it.y1 - it.y0, it.x1 - it.x0);
        if (p >= 1) {
          s.items.splice(j, 1);
          strikeImpact(s, it.x1, it.y1, it.dmg, it.rocket || s.kind === 'bomber');
        }
      }

      if (s.dead) {
        list.splice(i, 1);
        if (state.strikeQueue.length) {
          const nx = state.strikeQueue.shift();
          launchStrike(nx.team, nx.kind);
        }
      }
    }
  }

  function drawStrikes(g, t) {
    for (let i = 0; i < state.strikes.length; i++) {
      const s = state.strikes[i];

      if (s.trail && s.trail.length) {
        for (let k = 0; k < s.trail.length; k++) {
          const p = s.trail[k];
          p.life -= 0.035;
          if (p.life <= 0) continue;
          g.globalAlpha = p.life * 0.55;
          g.fillStyle = '#cfd8e2';
          g.beginPath(); g.arc(p.x, p.y, 6 * p.life + 2, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        if (s.trail[0] && s.trail[0].life <= 0) s.trail.shift();
      }

      if (s.kind === 'nuke') {
        const cx = FIELD.castleX[s.target];
        if (!s.hit && s.pos) {
          g.save(); g.translate(s.pos.x, s.pos.y); g.rotate(Math.PI);
          g.drawImage(strikeSprites.missile, -16, -40, 32, 80);
          g.restore();
          g.globalAlpha = 0.8; g.fillStyle = '#ffd08a';
          g.beginPath(); g.arc(s.pos.x, s.pos.y - 46, 12, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
        if (s.shock != null) {
          const r = s.shock * 1000;
          const k = clamp(1 - s.shock / 1.6, 0, 1);
          if (r < 1600) {
            g.globalAlpha = k * 0.9;
            g.strokeStyle = '#fff1cf'; g.lineWidth = 34 * k + 6;
            g.beginPath(); g.ellipse(cx, FIELD.castleBaseY - 120, r, r * 0.42, 0, 0, Math.PI * 2); g.stroke();
            g.globalAlpha = k * 0.5;
            g.strokeStyle = '#ff9a3c'; g.lineWidth = 16 * k + 3;
            g.beginPath(); g.ellipse(cx, FIELD.castleBaseY - 120, r * 0.72, r * 0.3, 0, 0, Math.PI * 2); g.stroke();
            g.globalAlpha = 1;
          }
          if (s.mush != null && s.mush < 1.2) {
            const dk = clamp(1 - s.mush / 1.2, 0, 1);
            g.globalAlpha = dk * 0.55;
            g.fillStyle = '#c8b49a';
            for (let q = 0; q < 5; q++) {
              const ang = (q / 5) * Math.PI * 2;
              g.beginPath();
              g.ellipse(cx + Math.cos(ang) * 220 * (1 - dk * 0.4), FIELD.castleBaseY - 60 + Math.sin(ang) * 40,
                90 * (1.2 - dk * 0.5), 50 * (1.2 - dk * 0.5), 0, 0, Math.PI * 2);
              g.fill();
            }
            g.globalAlpha = 1;
          }
        }
        if (s.mush != null) {
          const k = clamp(s.mush / 2.8, 0, 1);
          const sc = 0.4 + k * 0.95;
          g.globalAlpha = k < 0.62 ? 1 : clamp(1 - (k - 0.62) / 0.38, 0, 1);
          const w = 400 * sc, h = 480 * sc;
          g.drawImage(strikeSprites.mush, cx - w / 2, FIELD.castleBaseY - 120 - h, w, h);
          g.globalAlpha = 1;
        }
        continue;
      }
      if (s.kind === 'missile' && s.pos) {
        g.save(); g.translate(s.pos.x, s.pos.y); g.rotate(s.angle || 0);
        g.drawImage(strikeSprites.missile, -20, -50, 40, 100);
        g.restore();
        g.globalAlpha = 0.9; g.fillStyle = '#ff9a3c';
        g.beginPath(); g.arc(s.pos.x - Math.sin(s.angle || 0) * 42, s.pos.y + Math.cos(s.angle || 0) * 42, 10, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (s.kind === 'cruise') {
        for (let k = 0; k < STRIKES.cruise.hits; k++) {
          const p = s.firedPos && s.firedPos[k];
          if (!p) continue;
          if (s.hitList && s.hitList[k]) continue;
          g.save(); g.translate(p.x, p.y); g.rotate(s.team === 1 ? 0 : Math.PI);
          g.drawImage(strikeSprites.cruise, -40, -13, 80, 26);
          g.restore();
          g.globalAlpha = 0.75; g.fillStyle = '#ff9a3c';
          g.beginPath(); g.arc(p.x - s.dir * 42, p.y, 7, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
      } else if (s.kind === 'jet' && s.pos) {
        g.save(); g.translate(s.pos.x, s.pos.y); g.rotate(s.angle || 0);
        g.drawImage(strikeSprites.jet, -90, -40, 180, 80);
        g.restore();
        g.globalAlpha = 0.45; g.fillStyle = '#c9d6e2';
        g.beginPath(); g.ellipse(s.pos.x - s.dir * 95, s.pos.y + 4, 60, 6, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (s.kind === 'bomber' && s.pos) {
        g.save(); g.translate(s.pos.x, s.pos.y); g.rotate(s.angle || 0);
        g.drawImage(strikeSprites.bomber, -120, -48, 240, 96);
        g.restore();
        g.globalAlpha = 0.4; g.fillStyle = '#c9d6e2';
        g.beginPath(); g.ellipse(s.pos.x - s.dir * 120, s.pos.y + 6, 70, 7, 0, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      } else if (s.kind === 'heli' && s.pos) {
        g.save(); g.translate(s.pos.x, s.pos.y); g.rotate(s.angle || 0);
        g.drawImage(strikeSprites.heli, -85, -42, 170, 84);
        g.restore();
        const r = 62 + Math.sin(t * 40) * 8;
        g.strokeStyle = 'rgba(25,30,35,.4)'; g.lineWidth = 6;
        g.beginPath(); g.ellipse(s.pos.x, s.pos.y - 34, r, 8, 0, 0, Math.PI * 2); g.stroke();
      }

      for (let j = 0; j < s.items.length; j++) {
        const it = s.items[j];
        if (it.x == null) continue;
        if (it.kind === 'bomb') {
          g.save(); g.translate(it.x, it.y); g.rotate(it.ang || 0);
          g.drawImage(strikeSprites.bomb, -11, -20, 22, 40);
          g.restore();
        } else {
          if (it.rocket) {
            g.globalAlpha = 0.4; g.strokeStyle = '#cfd8e2'; g.lineWidth = 5;
            g.beginPath(); g.moveTo(it.x, it.y);
            g.lineTo(it.x - Math.cos(it.ang) * 46, it.y - Math.sin(it.ang) * 46); g.stroke();
            g.globalAlpha = 1;
            g.save(); g.translate(it.x, it.y); g.rotate(it.ang + Math.PI / 2);
            g.drawImage(strikeSprites.missile, -8, -20, 16, 40);
            g.restore();
          } else {
            g.drawImage(strikeSprites.shell, it.x - 8, it.y - 8, 16, 16);
          }
        }
      }
    }
    g.globalAlpha = 1;
  }

  /* ---- أوامر المذيع/الأحداث ---- */
  function startRound(len) {
    /* وضع المشاهد: الصوت يعمل، نحاول استئناف السياق مع بداية كل جولة */
    if (document.body.classList.contains('live-mode')) { Sfx.setMuted(false); Sfx.resume(); Sfx.keepMusic(); }
    state.roundLength = clamp(Number(len) || 180, 15, 3600);
    state.teams[1] = { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 };
    state.teams[2] = { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 };
    state.units.length = 0; state.projectiles.length = 0;
    state.spawnQueue.length = 0;
    state.particles.length = 0; state.floaters.length = 0;
    state.strikes.length = 0; state.strikeQueue.length = 0;
    state.craters.length = 0; state.flash = 0;
    state.feed.length = 0;
    state.timeLeft = state.roundLength;
    state.countdown = 3;
    state.phase = 'countdown';
    state.result = null;
    state.resultTimer = 0;
    renderFeed();
    feed('بدأت الجولة — اكتب 1 أو 2', 0);
    emit('roundStart', {});
  }

  function endRound(reason) {
    if (state.phase === 'result' || state.phase === 'idle') return;
    const a = state.teams[1], b = state.teams[2];
    let winner = 0;
    if (a.hp <= 0 && b.hp > 0) winner = 2;
    else if (b.hp <= 0 && a.hp > 0) winner = 1;
    else if (a.hp > b.hp) winner = 1;
    else if (b.hp > a.hp) winner = 2;
    else if (a.coins > b.coins) winner = 1;
    else if (b.coins > a.coins) winner = 2;

    state.result = {
      winner,
      reason: reason || 'time',
      top1: topSupporter(1),
      top2: topSupporter(2),
      coins1: a.coins,
      coins2: b.coins
    };
    state.phase = 'result';
    state.resultTimer = 12;
    showResult(state.result);
    Sfx.play('win', { volume: 0.9, gap: 0 });
    feed(winner ? ('فاز ' + TEAMS[winner].name) : 'تعادل', winner);
    emit('result', { result: state.result });
  }

  function resetToIdle() {
    state.phase = 'idle';
    [1, 2].forEach((t) => { state.teams[t].coins = 0; state.teams[t].supporters.clear(); state.teams[t].hitFlash = 0; });
    state.feed.length = 0;
    renderFeed();
    state.units.length = 0; state.projectiles.length = 0;
    state.spawnQueue.length = 0;
    state.particles.length = 0; state.floaters.length = 0;
    state.strikes.length = 0; state.strikeQueue.length = 0;
    state.craters.length = 0; state.flash = 0;
    state.teams[1].hp = CASTLE_HP; state.teams[2].hp = CASTLE_HP;
    state.timeLeft = state.roundLength;
    hideResult();
  }

  /* ---- الأحداث الواردة من المصدر ---- */
  function handleJoin({ user, team }) {
    const t = team === 2 ? 2 : 1;
    recordSupporter(t, user, 0);
    feed('انضم ' + (user || 'مشاهد') + ' إلى ' + TEAMS[t].name, t);
    Sfx.play('join', { volume: 0.5, gap: 0.15 });
  }

  function handleGift({ user, giftId, coins, team, count }) {
    const t = team === 2 ? 2 : 1;
    const tm = state.teams[t];
    let g = state.mapping.find((m) => m.id === giftId) || state.mapping.find((m) => m.coins === coins);
    if (!g) g = state.mapping[0];
    const mult = clamp(Number(count) || 1, 1, 99);
    const value = (coins != null ? Number(coins) : g.coins) * mult;
    tm.coins += value;
    recordSupporter(t, user, value);

    if (g.effect === 'heal') {
      tm.hp = Math.min(CASTLE_HP, tm.hp + CASTLE_HP * 0.22);
      floatText(FIELD.castleX[t], FIELD.castleBaseY - 430, '+علاج', '#8ff0b0', 40);
      burst(FIELD.castleX[t], FIELD.castleBaseY - 200, 24, '#7ef0a2', 130, 4);
    } else if (g.effect === 'speed') {
      tm.boostUntil = state.time + 25;
      floatText(FIELD.castleX[t], FIELD.castleBaseY - 430, 'سرعة!', '#ffe08a', 40);
    } else if (g.strike && g.strike !== 'none') {
      for (let i = 0; i < mult; i++) launchStrike(t, g.strike);
    } else if (g.unit && g.unit !== 'none') {
      spawnUnits(t, g.unit, (g.count || 1) * mult, user);
    }
    feed((g.icon || '🎁') + ' ' + (user || 'مشاهد') + ' أرسل ' + g.name + ' — ' + fmt(value) + ' 🪙', t);
    Sfx.play('gift', { volume: 0.75, rate: clamp(0.85 + value / 9000, 0.85, 1.3), gap: 0.05 });
    emit('gift', { team: t, user: user || 'مشاهد', gift: g.name, value: value, count: mult });
  }

  /* ---- القتال ---- */
  function rebuildGrid() {
    grid.clear();
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.dying) continue;
      const k = ((u.x / 200) | 0) + ':' + ((u.y / 200) | 0);
      let cell = grid.get(k);
      if (!cell) { cell = []; grid.set(k, cell); }
      cell.push(u);
    }
  }

  function nearestEnemy(u, maxDist) {
    const cell = 200;
    const cx = (u.x / cell) | 0, cy = (u.y / cell) | 0;
    const span = Math.max(1, Math.ceil(maxDist / cell));
    let best = null, bestD = maxDist * maxDist;
    for (let gx = cx - span; gx <= cx + span; gx++) {
      for (let gy = cy - span; gy <= cy + span; gy++) {
        const bucket = grid.get(gx + ':' + gy);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          if (e.team === u.team || e.dying) continue;
          const dx = e.x - u.x, dy = (e.y - u.y) * 0.7;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = e; }
        }
      }
    }
    return best;
  }

  function damageUnit(e, dmg, fromTeam) {
    e.hp -= dmg;
    e.hitT = 0.12;
    if (e.hp <= 0 && !e.dying) {
      e.dying = 0.5;
      burst(e.x, e.y - 16 * e.scale, 6, fromTeam === 1 ? '#9fe8b4' : '#ffb0a6', 90, 3);
    }
  }

  function castleDamage(team, dmg) {
    const t = state.teams[team];
    if (t.hp <= 0) return;
    t.hp = Math.max(0, t.hp - dmg);
    t.hitFlash = 0.35;
    state.shake = Math.min(9, state.shake + 2.4);
    if (Math.random() < 0.5) {
      const x = FIELD.castleX[team] + rand(-90, 90);
      burst(x, FIELD.castleBaseY - rand(120, 420), 5, '#ffd08a', 120, 4);
    }
    if (t.hp <= 0) {
      burst(FIELD.castleX[team], FIELD.castleBaseY - 200, 60, '#ffcf7a', 320, 7);
      endRound('castle');
    }
  }

  function updateCombat(dt) {
    rebuildGrid();
    const units = state.units;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.dying) { u.dying -= dt; continue; }
      if (u.hitT > 0) u.hitT -= dt;
      if (u.labelT > 0) u.labelT -= dt;

      const boost = state.teams[u.team].boostUntil > state.time ? 1.55 : 1;
      const def = u.def;

      u.checkIn -= dt;
      if (u.checkIn <= 0) {
        u.checkIn = 0.3 + Math.random() * 0.3;
        u.target = nearestEnemy(u, 620);
        if (u.target && (u.target.dying || u.target.hp <= 0)) u.target = null;
      }

      const tgt = u.target;
      if (tgt && !tgt.dying) {
        const dx = tgt.x - u.x;
        const dist = Math.abs(dx) + Math.abs(tgt.y - u.y) * 0.7;
        if (dist > def.range) {
          const sp = def.speed * boost * dt;
          u.x += Math.sign(dx) * sp * 0.85;
          u.y += clamp(tgt.y - u.y, -1, 1) * sp * 0.75;
          u.moving = true;
        } else {
          u.moving = false;
          u.cd -= dt;
          if (u.cd <= 0) {
            u.cd = def.cd;
            if (def.kind === 'ranged') {
              state.projectiles.push({
                kind: def.proj, x: u.x + u.dir * 14, y: u.y - 40 * u.scale,
                tx: tgt.x, ty: tgt.y - 10, team: u.team, dmg: def.dmg,
                t: 0, dur: def.proj === 'boulder' ? 1.15 : 0.42, splash: def.splash || 0,
                sx: u.x, sy: u.y - 40 * u.scale
              });
            } else if (def.splash) {
              for (let k = 0; k < state.units.length; k++) {
                const e = state.units[k];
                if (e.team === u.team || e.dying) continue;
                if (Math.hypot(e.x - tgt.x, e.y - tgt.y) < def.splash) damageUnit(e, def.dmg * 0.75, u.team);
              }
              burst(tgt.x, tgt.y, 10, '#ffd9a0', 200, 5);
            } else {
              damageUnit(tgt, def.dmg, u.team);
              if (Math.random() < 0.25) burst(tgt.x, tgt.y - 20, 2, '#ffe6a8', 60, 3);
            }
          }
        }
      } else {
        const gate = FIELD.gateX[u.team === 1 ? 2 : 1] + (u.jitter || 0);
        const distGate = Math.abs(gate - u.x);
        if (distGate > 6) {
          u.x += u.dir * def.speed * boost * dt;
          u.moving = true;
          if (u.type === 'shield' && Math.random() < dt * 2 && state.particles.length < 260) {
            state.particles.push({
              x: u.x - u.dir * 18, y: u.y - 2, vx: -u.dir * rand(10, 40), vy: rand(-24, -6),
              life: rand(0.35, 0.7), max: 0.7, color: 'rgba(198,180,140,.55)', size: rand(3, 6), grav: -6
            });
          }
        } else {
          u.moving = false;
          u.cd -= dt;
          if (u.cd <= 0 && state.phase === 'running') {
            u.cd = def.cd * 1.4;
            castleDamage(u.team === 1 ? 2 : 1, def.dmg * def.castle);
            Sfx.play('hit', { volume: 0.5, rate: rand(0.9, 1.1), gap: 0.25 });
          }
        }
      }

      u.x = clamp(u.x, 150, 900);
      u.y = clamp(u.y, FIELD.yFar - 40, FIELD.yNear + 30);
    }

    for (let i = units.length - 1; i >= 0; i--) {
      if (units[i].dying !== 0 && units[i].dying <= 0) units.splice(i, 1);
    }
  }

  function updateProjectiles(dt) {
    const ps = state.projectiles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.t += dt;
      const k = clamp(p.t / p.dur, 0, 1);
      if (p.kind === 'boulder') {
        p.x = lerp(p.sx, p.tx, k);
        p.y = lerp(p.sy, p.ty, k) - Math.sin(k * Math.PI) * 190;
      } else {
        p.x = lerp(p.sx, p.tx, k);
        p.y = lerp(p.sy, p.ty, k) - Math.sin(k * Math.PI) * 26;
      }
      if (k >= 1) {
        if (p.splash) {
          burst(p.x, p.y, 12, '#c9a06a', 180, 5);
          for (let j = 0; j < state.units.length; j++) {
            const e = state.units[j];
            if (e.team === p.team || e.dying) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d < p.splash) damageUnit(e, p.dmg * (1 - (d / p.splash) * 0.5), p.team);
          }
        } else {
          let best = null, bestD = 70;
          for (let j = 0; j < state.units.length; j++) {
            const e = state.units[j];
            if (e.team === p.team || e.dying) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d < bestD) { bestD = d; best = e; }
          }
          if (best) damageUnit(best, p.dmg, p.team);
        }
        ps.splice(i, 1);
      }
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life -= dt; f.y -= 42 * dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
    [1, 2].forEach((t) => {
      const tm = state.teams[t];
      if (tm.hitFlash > 0) tm.hitFlash -= dt;
      if (tm.shake > 0) tm.shake -= dt;
    });
  }

  /* ------------------------------------------------------------- 5) الرسم */
  let bgCanvas = null;
  const castleSprites = { 1: [], 2: [] };

  function roundRect(g, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  /* --- خلفية ثابتة: سماء، تلال، غابة، أرض، طريق، فينييت --- */
  function buildBackground() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    // سماء
    const sky = g.createLinearGradient(0, 0, 0, FIELD.horizon + 60);
    sky.addColorStop(0, '#141c26');
    sky.addColorStop(0.35, '#2b3644');
    sky.addColorStop(0.68, '#5a4a3c');
    sky.addColorStop(0.88, '#8a5a2f');
    sky.addColorStop(1, '#b06a2a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, FIELD.horizon + 80);

    // شمس
    const sun = g.createRadialGradient(700, 380, 10, 700, 380, 420);
    sun.addColorStop(0, 'rgba(255,168,80,.55)');
    sun.addColorStop(0.3, 'rgba(230,120,50,.25)');
    sun.addColorStop(1, 'rgba(200,90,40,0)');
    g.fillStyle = sun;
    g.fillRect(240, 0, 900, 760);

    // سحاب
    g.fillStyle = 'rgba(26,32,42,.55)';
    [[210, 250, 120, 30], [250, 238, 70, 26], [880, 190, 150, 34], [930, 178, 90, 26], [520, 140, 90, 22]]
      .forEach(([x, y, w, h]) => {
        g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fill();
      });

    // تلال بعيدة
    const hills = (yBase, color, amp, step) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, yBase);
      for (let x = 0; x <= W; x += step) {
        g.quadraticCurveTo(x + step / 2, yBase - amp * (0.6 + Math.sin(x * 0.01) * 0.4), x + step, yBase);
      }
      g.lineTo(W, FIELD.horizon + 120); g.lineTo(0, FIELD.horizon + 120);
      g.closePath(); g.fill();
    };
    hills(FIELD.horizon - 30, '#3d4854', 90, 260);
    hills(FIELD.horizon + 10, '#2f3b32', 70, 200);

    // غابة
    g.fillStyle = '#1b2a22';
    for (let x = -40; x < W + 40; x += 34) {
      const h = 90 + Math.sin(x * 0.07) * 34 + Math.random() * 22;
      g.beginPath();
      g.moveTo(x, FIELD.horizon + 46);
      g.lineTo(x + 17, FIELD.horizon + 46 - h);
      g.lineTo(x + 34, FIELD.horizon + 46);
      g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(80,120,80,.22)';
    for (let x = -20; x < W + 20; x += 52) {
      g.beginPath();
      g.moveTo(x, FIELD.horizon + 40);
      g.lineTo(x + 12, FIELD.horizon + 10 - Math.random() * 40);
      g.lineTo(x + 24, FIELD.horizon + 40);
      g.closePath(); g.fill();
    }

    // أرض
    const ground = g.createLinearGradient(0, FIELD.horizon + 40, 0, H);
    ground.addColorStop(0, '#4c5733');
    ground.addColorStop(0.35, '#3f4a29');
    ground.addColorStop(1, '#232a1a');
    g.fillStyle = ground;
    g.fillRect(0, FIELD.horizon + 40, W, H - FIELD.horizon - 40);

    // خطوط عمق
    g.save();
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const y = lerp(FIELD.horizon + 50, H + 40, t * t);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.045)';
      g.fillRect(0, y, W, 6 + t * 26);
    }
    g.restore();

    // طريق ترابي بين القلعتين
    g.beginPath();
    g.moveTo(120, FIELD.horizon + 60);
    g.lineTo(960, FIELD.horizon + 60);
    g.lineTo(1180, H);
    g.lineTo(-100, H);
    g.closePath();
    const road = g.createLinearGradient(0, FIELD.horizon + 60, 0, H);
    road.addColorStop(0, 'rgba(120,104,74,.38)');
    road.addColorStop(0.4, 'rgba(128,110,78,.46)');
    road.addColorStop(1, 'rgba(96,82,58,.34)');
    g.fillStyle = road; g.fill();

    // عشب عشوائي
    for (let i = 0; i < 420; i++) {
      const y = rand(FIELD.horizon + 60, H);
      const x = rand(0, W);
      const s = 1 + (y - FIELD.horizon) / 900;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(104,140,80,.45)' : 'rgba(44,68,40,.5)';
      g.lineWidth = 1.5 * s;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rand(-3, 3) * s, y - rand(6, 16) * s); g.stroke();
    }
    // حصى
    for (let i = 0; i < 90; i++) {
      const y = rand(FIELD.horizon + 120, H);
      g.fillStyle = 'rgba(120,110,95,.35)';
      g.beginPath(); g.ellipse(rand(0, W), y, rand(2, 6), rand(1, 3), 0, 0, Math.PI * 2); g.fill();
    }

    // ضباب عند الأفق
    const haze = g.createLinearGradient(0, FIELD.horizon - 40, 0, FIELD.horizon + 150);
    haze.addColorStop(0, 'rgba(230,238,225,.75)');
    haze.addColorStop(1, 'rgba(230,238,225,0)');
    g.fillStyle = haze;
    g.fillRect(0, FIELD.horizon - 40, W, 200);

    // فينييت
    const vg = g.createRadialGradient(W / 2, H * 0.45, H * 0.28, W / 2, H * 0.5, H * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.42)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    bgCanvas = c;
  }

  /* --- قلعة مرسومة مسبقاً (3 حالات ضرر) --- */
  function makeCastle(teamId, stage) {
    const T = TEAMS[teamId];
    const CW = 400, CH = 780;
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d');
    const cx = CW / 2, base = CH - 20;
    const D = 26;                      // عمق وهمي (إزاحة الوجه الجانبي)

    const stone = stage >= 2 ? '#8d8574' : '#d3c9b2';
    const stoneMid = stage >= 2 ? '#6d6555' : '#b3a992';
    const stoneDark = stage >= 2 ? '#4b463a' : '#8a816d';
    const stoneLight = stage >= 2 ? '#a29a86' : '#efe7d2';

    g.fillStyle = 'rgba(0,0,0,.30)';
    g.beginPath(); g.ellipse(cx + 10, base + 8, 200, 30, 0, 0, Math.PI * 2); g.fill();

    g.fillStyle = stoneDark;
    roundRect(g, cx - 180, base - 34, 360, 38, 8); g.fill();
    g.fillStyle = stoneMid;
    roundRect(g, cx - 180, base - 34, 340, 30, 8); g.fill();

    function bricks(x, y, w, h, tone, alpha) {
      g.globalAlpha = alpha == null ? 1 : alpha;
      g.fillStyle = tone;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(70,60,45,.22)';
      g.lineWidth = 1.3;
      for (let by = y + 18; by < y + h - 2; by += 24) {
        g.beginPath(); g.moveTo(x, by); g.lineTo(x + w, by); g.stroke();
        const off = (((by - y) / 24) | 0) % 2 ? 19 : 0;
        for (let bx = x + off; bx < x + w - 4; bx += 40) {
          g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by - 24); g.stroke();
        }
      }
    }

    function block(x, w, h, roofH) {
      const top = base - 34 - h;
      const right = x + w / 2;
      g.fillStyle = stoneDark;
      g.beginPath();
      g.moveTo(right, top);
      g.lineTo(right + D, top - D * 0.72);
      g.lineTo(right + D, base - 34 - D * 0.72);
      g.lineTo(right, base - 34);
      g.closePath(); g.fill();

      const grad = g.createLinearGradient(x - w / 2, 0, right, 0);
      grad.addColorStop(0, stoneLight);
      grad.addColorStop(0.55, stone);
      grad.addColorStop(1, stoneMid);
      bricks(x - w / 2, top, w, h, grad);

      g.fillStyle = stoneLight;
      g.beginPath();
      g.moveTo(x - w / 2, top);
      g.lineTo(right, top);
      g.lineTo(right + D, top - D * 0.72);
      g.lineTo(x - w / 2 + D * 0.4, top - D * 0.3);
      g.closePath(); g.fill();

      const merlons = Math.max(3, Math.round(w / 30));
      for (let i = 0; i < merlons; i++) {
        if (stage >= 1 && i === Math.floor(merlons / 2)) continue;
        const mw = w / merlons - 4;
        const mx = x - w / 2 + i * (w / merlons) + 2;
        g.fillStyle = stoneLight;
        g.fillRect(mx, top - 20, mw, 22);
        g.fillStyle = 'rgba(90,80,60,.25)';
        g.fillRect(mx, top - 4, mw, 4);
        g.fillStyle = stoneDark;
        g.fillRect(mx + mw, top - 20, 5, 22);
      }

      if (roofH > 0) {
        const apex = top - 20 - roofH;
        const rg = g.createLinearGradient(x - w / 2, top, x + w / 2, top - roofH);
        rg.addColorStop(0, T.light);
        rg.addColorStop(0.5, T.main);
        rg.addColorStop(1, T.dark);
        g.fillStyle = rg;
        g.beginPath();
        g.moveTo(x - w / 2 - 12, top - 18);
        g.lineTo(x, apex);
        g.lineTo(right + 12, top - 18);
        g.closePath(); g.fill();
        g.fillStyle = T.dark;
        g.beginPath();
        g.moveTo(x, apex);
        g.lineTo(right + 12, top - 18);
        g.lineTo(right + 12 + D, top - 18 - D * 0.6);
        g.lineTo(x + D, apex - D * 0.5);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(x - w / 2 - 12, top - 18); g.lineTo(x, apex); g.stroke();

        if (stage < 2) {
          g.strokeStyle = '#4a3a28'; g.lineWidth = 3.5;
          g.beginPath(); g.moveTo(x, apex); g.lineTo(x, apex - 52); g.stroke();
          const wave = Math.sin(teamId * 2.1 + x) * 4;
          g.fillStyle = T.trim;
          g.beginPath();
          g.moveTo(x, apex - 52);
          g.quadraticCurveTo(x + 26, apex - 46 + wave, x + 40, apex - 34);
          g.quadraticCurveTo(x + 24, apex - 24 - wave, x, apex - 30);
          g.closePath(); g.fill();
        }
      }
      return top;
    }

    const leftTop = block(cx - 118, 92, 236, 78);
    const rightTop = block(cx + 118, 92, 236, 78);
    const keepTop = block(cx, 172, 352, 104);

    const gw = 82, gh = 120;
    g.fillStyle = '#241c14';
    g.beginPath();
    g.moveTo(cx - gw / 2, base - 34);
    g.lineTo(cx - gw / 2, base - 34 - gh + 34);
    g.quadraticCurveTo(cx, base - 34 - gh - 18, cx + gw / 2, base - 34 - gh + 34);
    g.lineTo(cx + gw / 2, base - 34);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(120,86,52,.55)'; g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(cx - gw / 2 + i * gw / 4, base - 34);
      g.lineTo(cx - gw / 2 + i * gw / 4, base - 34 - gh + 24); g.stroke();
    }
    g.strokeStyle = 'rgba(200,205,215,.28)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx - gw / 2 + 6, base - 74); g.lineTo(cx + gw / 2 - 6, base - 74); g.stroke();
    g.strokeStyle = T.main; g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx - gw / 2, base - 34 - gh + 34);
    g.quadraticCurveTo(cx, base - 34 - gh - 18, cx + gw / 2, base - 34 - gh + 34);
    g.stroke();

    function win(x, y, w, h) {
      const gl = g.createRadialGradient(x, y - h / 2, 2, x, y - h / 2, w * 2.6);
      gl.addColorStop(0, 'rgba(255,196,96,.55)');
      gl.addColorStop(1, 'rgba(255,196,96,0)');
      g.fillStyle = gl;
      g.fillRect(x - w * 2.6, y - h * 2.2, w * 5.2, h * 4);
      g.fillStyle = '#ffce78';
      g.beginPath();
      g.moveTo(x - w / 2, y);
      g.lineTo(x - w / 2, y - h + w / 2);
      g.quadraticCurveTo(x, y - h - 4, x + w / 2, y - h + w / 2);
      g.lineTo(x + w / 2, y);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,240,200,.75)';
      g.fillRect(x - w / 2 + 2, y - h + 4, w / 2 - 1, h / 2);
    }
    win(cx, base - 34 - 300, 26, 40);
    win(cx - 118, leftTop + 74, 20, 30);
    win(cx + 118, rightTop + 74, 20, 30);
    win(cx, base - 34 - 190, 22, 32);

    for (let i = -1; i <= 1; i += 2) {
      const bx = cx + i * 56, by = base - 34 - 352 + 96;
      g.fillStyle = T.main;
      g.beginPath();
      g.moveTo(bx - 15, by); g.lineTo(bx + 15, by);
      g.lineTo(bx + 15, by + 76); g.lineTo(bx, by + 58); g.lineTo(bx - 15, by + 76);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(bx, by, 15, 76);
      g.fillStyle = T.trim;
      g.beginPath(); g.arc(bx, by + 28, 8, 0, Math.PI * 2); g.fill();
    }

    if (stage >= 1) {
      g.strokeStyle = 'rgba(40,32,22,.6)';
      g.lineWidth = 3.5;
      [[cx - 46, base - 320], [cx + 34, base - 250], [cx - 104, base - 190]].forEach(([x, y]) => {
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + 16, y + 38); g.lineTo(x + 4, y + 70); g.lineTo(x + 22, y + 106);
        g.stroke();
      });
      g.fillStyle = 'rgba(30,24,18,.35)';
      g.beginPath(); g.ellipse(cx + 24, base - 210, 36, 50, 0.3, 0, Math.PI * 2); g.fill();
    }
    if (stage >= 2) {
      g.fillStyle = '#3c352c';
      g.beginPath();
      g.moveTo(cx - 86, keepTop - 20);
      g.lineTo(cx - 22, keepTop + 54);
      g.lineTo(cx + 20, keepTop + 18);
      g.lineTo(cx + 86, keepTop + 64);
      g.lineTo(cx + 86, keepTop - 20);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fillRect(cx - 86, keepTop + 40, 172, 46);
      g.fillStyle = '#2b251f';
      g.beginPath(); g.ellipse(cx + 36, base - 160, 24, 30, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx - 64, base - 96, 18, 24, 0, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.3;
      g.fillStyle = '#1b1712';
      g.fillRect(cx - 190, base - 340, 380, 320);
      g.globalAlpha = 1;
    }
    return c;
  }

  function buildCastleSprites() {
    [1, 2].forEach((t) => {
      castleSprites[t] = [0, 1, 2].map((s) => makeCastle(t, s));
    });
  }

  const SKIN = '#e9c39c';

  function drawInfantry(g, u, t, T) {
    const step = u.moving ? Math.sin(t * 11 + u.phase) * 3 : 0;
    // أرجل
    g.fillStyle = '#3a3f4a';
    g.fillRect(-6, -14 + Math.max(0, step), 5, 14);
    g.fillRect(2, -14 + Math.max(0, -step), 5, 14);
    // جسم
    g.fillStyle = T.main;
    roundRect(g, -9, -36, 18, 24, 5); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(-9, -30, 18, 4);
    // ذراع ورمح
    g.strokeStyle = '#6b4a2a'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(4, -40); g.lineTo(15, -66); g.stroke();
    g.fillStyle = '#cfd6dd';
    g.beginPath(); g.moveTo(15, -66); g.lineTo(19, -74); g.lineTo(12, -70); g.closePath(); g.fill();
    // رأس
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(0, -44, 7, 0, Math.PI * 2); g.fill();
    // خوذة
    g.fillStyle = '#b8c0c9';
    g.beginPath(); g.arc(0, -45, 8, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = T.trim;
    g.fillRect(-8, -46, 16, 3);
    // درع
    g.fillStyle = T.dark;
    g.beginPath(); g.ellipse(-9, -28, 7, 11, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = T.light; g.lineWidth = 1.6; g.stroke();
  }

  function drawArcher(g, u, t, T) {
    const step = u.moving ? Math.sin(t * 10 + u.phase) * 2.5 : 0;
    g.fillStyle = '#4a3f33';
    g.fillRect(-5, -12 + Math.max(0, step), 4, 12);
    g.fillRect(2, -12 + Math.max(0, -step), 4, 12);
    g.fillStyle = '#7b6a4f';
    roundRect(g, -8, -34, 16, 23, 5); g.fill();
    g.fillStyle = T.main;
    roundRect(g, -8, -34, 16, 7, 4); g.fill();
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(0, -41, 6.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4f6b3a';
    g.beginPath(); g.arc(0, -42, 7.5, Math.PI, Math.PI * 2); g.fill();
    // قوس
    g.strokeStyle = '#8b5e34'; g.lineWidth = 2.6;
    g.beginPath(); g.arc(9, -32, 15, -1.1, 1.1); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(15, -45); g.lineTo(15, -19); g.stroke();
    // جعبة
    g.fillStyle = '#5c4326';
    g.beginPath(); g.ellipse(-9, -30, 4, 8, 0.2, 0, Math.PI * 2); g.fill();
  }

  function drawShield(g, u, t, T) {
    const step = u.moving ? Math.sin(t * 5.5 + u.phase) * 2 : 0;
    g.fillStyle = '#262a31';
    g.fillRect(-9, -16 + Math.max(0, step), 8, 16);
    g.fillRect(1, -16 + Math.max(0, -step), 8, 16);
    g.fillStyle = '#3a4149';
    roundRect(g, -12, -42, 24, 28, 6); g.fill();
    g.fillStyle = T.main;
    g.fillRect(-12, -33, 24, 5);
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(0, -50, 7.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4e5762';
    g.beginPath(); g.arc(0, -51, 9.5, Math.PI, Math.PI * 2); g.fill();
    g.fillRect(-9.5, -51, 19, 7);
    g.fillStyle = '#10141a';
    g.fillRect(-6, -49.5, 12, 2.6);
    g.fillStyle = '#5f6874';
    roundRect(g, 5, -60, 21, 48, 5); g.fill();
    g.fillStyle = '#7e8794';
    roundRect(g, 8, -57, 15, 42, 4); g.fill();
    g.fillStyle = T.main;
    g.fillRect(8, -41, 15, 6);
    g.fillStyle = '#1d2229';
    g.beginPath(); g.arc(15, -33, 3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3f2d1c'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-11, -72); g.lineTo(-7, -20); g.stroke();
    g.fillStyle = '#b9c2cc';
    g.beginPath(); g.moveTo(-12, -72); g.lineTo(-9, -83); g.lineTo(-5, -71); g.fill();
  }

  function drawSiege(g, u, t, T) {
    const rock = u.moving ? Math.sin(t * 4 + u.phase) * 1.2 : 0;
    // قاعدة خشبية
    g.fillStyle = '#6b4a2a';
    roundRect(g, -30, -26, 60, 16, 4); g.fill();
    g.fillStyle = '#573b21';
    g.fillRect(-30, -26, 60, 4);
    // عجلات
    [[-18, -10], [18, -10]].forEach(([x, y]) => {
      g.fillStyle = '#3f2c18';
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#8a6a44'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rock;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g.stroke();
      }
    });
    // ذراع
    g.strokeStyle = '#7d5a34'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(-6, -22); g.lineTo(14, -58 - rock * 4); g.stroke();
    g.fillStyle = '#4a3a2a';
    g.beginPath(); g.arc(16, -60 - rock * 4, 8, 0, Math.PI * 2); g.fill();
    // حجر
    g.fillStyle = '#8e8a80';
    g.beginPath(); g.arc(16, -64 - rock * 4, 6, 0, Math.PI * 2); g.fill();
    // علم الفريق
    g.fillStyle = T.main;
    g.fillRect(-32, -60, 4, 36);
    g.beginPath(); g.moveTo(-28, -60); g.lineTo(-6, -54); g.lineTo(-28, -46); g.closePath(); g.fill();
  }

  function drawTitan(g, u, t, T) {
    const sway = Math.sin(t * 3 + u.phase) * 1.8;
    // هالة
    const aura = g.createRadialGradient(0, -70, 10, 0, -70, 90);
    aura.addColorStop(0, T.main + '55');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = aura;
    g.beginPath(); g.arc(0, -70, 90, 0, Math.PI * 2); g.fill();
    // ساقان ثقيلتان
    g.fillStyle = '#4a4f5a';
    g.fillRect(-16, -34, 13, 34);
    g.fillRect(4, -34, 13, 34);
    // دروع الساق
    g.fillStyle = T.dark;
    g.fillRect(-17, -20, 15, 8);
    g.fillRect(3, -20, 15, 8);
    // جسم
    g.fillStyle = '#5b6270';
    roundRect(g, -24, -92 + sway * 0.4, 48, 60, 12); g.fill();
    g.fillStyle = T.main;
    roundRect(g, -20, -86 + sway * 0.4, 40, 20, 8); g.fill();
    // كتفان
    g.fillStyle = '#6d7482';
    g.beginPath(); g.arc(-24, -88 + sway * 0.4, 13, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(24, -88 + sway * 0.4, 13, 0, Math.PI * 2); g.fill();
    g.fillStyle = T.trim;
    g.beginPath(); g.arc(-24, -90 + sway * 0.4, 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(24, -90 + sway * 0.4, 5, 0, Math.PI * 2); g.fill();
    // رأس بخوذة
    g.fillStyle = '#4a4f5a';
    roundRect(g, -12, -118 + sway * 0.6, 24, 28, 8); g.fill();
    g.fillStyle = '#20242c';
    g.fillRect(-9, -108 + sway * 0.6, 18, 6);
    // عينان متوهجتان
    g.fillStyle = '#ff6a4d';
    g.beginPath(); g.arc(-5, -105 + sway * 0.6, 2.6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(5, -105 + sway * 0.6, 2.6, 0, Math.PI * 2); g.fill();
    // تاج
    g.fillStyle = '#ffd479';
    g.beginPath();
    g.moveTo(-13, -118 + sway * 0.6); g.lineTo(-8, -132 + sway * 0.6); g.lineTo(-2, -120 + sway * 0.6);
    g.lineTo(3, -134 + sway * 0.6); g.lineTo(8, -120 + sway * 0.6); g.lineTo(13, -130 + sway * 0.6);
    g.lineTo(13, -116 + sway * 0.6); g.lineTo(-13, -116 + sway * 0.6);
    g.closePath(); g.fill();
    // مطرقة ضخمة
    g.strokeStyle = '#5a4326'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(26, -80 + sway); g.lineTo(40, -120 + sway); g.stroke();
    g.fillStyle = '#8a929e';
    roundRect(g, 28, -142 + sway, 30, 22, 6); g.fill();
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.fillRect(28, -128 + sway, 30, 8);
  }

  const UNIT_DRAW = {
    infantry: drawInfantry, archer: drawArcher, shield: drawShield,
    siege: drawSiege, titan: drawTitan
  };

  function drawUnit(g, u, t) {
    const T = TEAMS[u.team];
    const s = u.scale;
    g.save();
    g.translate(u.x, u.y);
    // ظل
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(0, 0, 14 * s, 5 * s, 0, 0, Math.PI * 2); g.fill();
    g.scale(u.dir * s, s);
    if (u.dying) g.globalAlpha = clamp(u.dying / 0.5, 0, 1);
    (UNIT_DRAW[u.type] || drawInfantry)(g, u, t, T);
    if (u.hitT > 0) {
      g.globalAlpha = 0.4;
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(6, -30, 4.5, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    }
    g.restore();

    // شريط صحة للوحدات الكبيرة
    if (u.type === 'titan' && u.hp < u.maxHp && !u.dying) {
      const w = 46 * s, h = 6;
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.fillRect(u.x - w / 2, u.y - (u.type === 'titan' ? 150 : 96) * s, w, h);
      g.fillStyle = T.main;
      g.fillRect(u.x - w / 2, u.y - (u.type === 'titan' ? 150 : 96) * s, w * (u.hp / u.maxHp), h);
    }
  }

  function drawLabels(g) {
    let shown = 0;
    for (let i = state.units.length - 1; i >= 0 && shown < 7; i--) {
      const u = state.units[i];
      if (!u.owner || u.labelT <= 1.5 || u.dying) continue;
      const alpha = clamp(u.labelT, 0, 1);
      g.globalAlpha = alpha;
      g.font = '700 19px Cairo, Tahoma, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,.75)';
      const yy = u.y - (u.type === 'titan' ? 172 : u.type === 'shield' ? 96 : 84) * u.scale;
      g.strokeText(u.owner, u.x, yy);
      g.fillStyle = '#fff';
      g.fillText(u.owner, u.x, yy);
      g.globalAlpha = 1;
      shown++;
    }
  }

  function drawProjectiles(g) {
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      if (p.kind === 'boulder') {
        g.fillStyle = 'rgba(0,0,0,.18)';
        g.beginPath(); g.ellipse(p.x, p.y + 6, 8, 3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#8e8a80';
        g.beginPath(); g.arc(p.x, p.y, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.3)';
        g.beginPath(); g.arc(p.x - 2.5, p.y - 2.5, 3, 0, Math.PI * 2); g.fill();
      } else {
        const ang = Math.atan2(p.ty - p.sy, p.tx - p.sx);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(ang);
        g.strokeStyle = '#6b4a2a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-12, 0); g.lineTo(8, 0); g.stroke();
        g.fillStyle = '#dfe6ec';
        g.beginPath(); g.moveTo(8, 0); g.lineTo(2, -3); g.lineTo(2, 3); g.closePath(); g.fill();
        g.strokeStyle = '#c9d2da'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(-12, 0); g.lineTo(-16, -3); g.moveTo(-12, 0); g.lineTo(-16, 3); g.stroke();
        g.restore();
      }
    }
  }

  function drawParticles(g) {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      g.globalAlpha = clamp(p.life / p.max, 0, 1);
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < state.floaters.length; i++) {
      const f = state.floaters[i];
      g.globalAlpha = clamp(f.life / f.max, 0, 1);
      g.font = '900 ' + f.size + 'px Cairo, Tahoma, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.65)';
      g.strokeText(f.text, f.x, f.y);
      g.fillStyle = f.color;
      g.fillText(f.text, f.x, f.y);
    }
    g.globalAlpha = 1;
  }

  function castleStage(team) {
    const r = state.teams[team].hp / CASTLE_HP;
    return r > 0.62 ? 0 : r > 0.28 ? 1 : 2;
  }

  function drawScene(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const shake = state.shake > 0 ? state.shake : 0;
    if (shake > 0.1) ctx.translate(rand(-shake, shake), rand(-shake, shake) * 0.6);

    ctx.drawImage(bgCanvas, 0, 0);

    // حفر وأثر احتراق
    if (state.craters.length) {
      for (let i = 0; i < state.craters.length; i++) {
        const c = state.craters[i];
        ctx.globalAlpha = c.a;
        ctx.fillStyle = '#1d160f';
        ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r, c.r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = c.a * 0.6;
        ctx.strokeStyle = '#0f0b07'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r * 1.05, c.r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // القلعتان
    [1, 2].forEach((team) => {
      const spr = castleSprites[team][castleStage(team)];
      const sc = FIELD.castleScale;
      const x = FIELD.castleX[team] - 200 * sc;
      const y = FIELD.castleBaseY - 760 * sc;
      ctx.drawImage(spr, x, y, 400 * sc, 780 * sc);
      const fl = state.teams[team].hitFlash;
      if (fl > 0) {
        const gx = FIELD.castleX[team], gy = FIELD.castleBaseY - 300;
        const glow = ctx.createRadialGradient(gx, gy, 20, gx, gy, 300);
        glow.addColorStop(0, 'rgba(255,214,150,' + (fl * 0.5).toFixed(3) + ')');
        glow.addColorStop(1, 'rgba(255,214,150,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = glow;
        ctx.fillRect(gx - 300, gy - 300, 600, 600);
        ctx.globalCompositeOperation = 'source-over';
      }
    });

    // نيران أقسام القلعة المتضررة
    [1, 2].forEach((team) => {
      const dmg = 1 - state.teams[team].hp / CASTLE_HP;
      if (dmg < 0.28) return;
      const n = dmg > 0.7 ? 3 : dmg > 0.45 ? 2 : 1;
      const cx = FIELD.castleX[team];
      for (let i = 0; i < n; i++) {
        const fx = cx + (i - (n - 1) / 2) * 92;
        const fy = FIELD.castleBaseY - 300 - i * 60;
        const fl = 0.6 + Math.sin(t * 9 + i * 2.1) * 0.25;
        const hgt = 60 + fl * 40;
        ctx.globalAlpha = 0.7;
        const grd = ctx.createRadialGradient(fx, fy, 4, fx, fy, hgt * 1.6);
        grd.addColorStop(0, 'rgba(255,170,60,.5)');
        grd.addColorStop(1, 'rgba(255,120,30,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(fx - hgt * 1.6, fy - hgt * 1.6, hgt * 3.2, hgt * 3.2);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#ff8a2b';
        ctx.beginPath(); ctx.moveTo(fx - 16, fy); ctx.quadraticCurveTo(fx - 6, fy - hgt, fx, fy - hgt * 1.25);
        ctx.quadraticCurveTo(fx + 8, fy - hgt * 0.8, fx + 16, fy); ctx.fill();
        ctx.fillStyle = '#ffd479';
        ctx.beginPath(); ctx.moveTo(fx - 8, fy); ctx.quadraticCurveTo(fx - 2, fy - hgt * 0.7, fx, fy - hgt * 0.85);
        ctx.quadraticCurveTo(fx + 4, fy - hgt * 0.55, fx + 8, fy); ctx.fill();
        ctx.globalAlpha = 1;
      }
    });

    // الوحدات مرتّبة حسب العمق
    const sorted = state.units.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < sorted.length; i++) drawUnit(ctx, sorted[i], t);
    drawLabels(ctx);
    drawProjectiles(ctx);
    drawStrikes(ctx, t);
    drawParticles(ctx);
    if (overlayCanvas) ctx.drawImage(overlayCanvas, 0, 0);

    // العد التنازلي
    // وميض الانفجارات
    if (state.flash > 0) {
      ctx.globalAlpha = Math.min(0.62, state.flash * 0.5);
      ctx.fillStyle = '#fff6e2';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    if (state.phase === 'countdown') {
      const n = Math.ceil(state.countdown);
      const k = 1 - (state.countdown % 1);
      ctx.save();
      ctx.globalAlpha = 0.25 + k * 0.75;
      ctx.font = '900 260px Cairo, Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 18;
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.strokeText(n, W / 2, H / 2 - 40);
      ctx.fillStyle = '#ffd479';
      ctx.fillText(n, W / 2, H / 2 - 40);
      ctx.restore();
    }

    if (state.phase === 'idle') {
      const isLiveView = document.body.classList.contains('live-mode');
      /* نُوسّط النص في المساحة الحرة يسار عمود الهدايا حتى لا يغطيه */
      const idleX = (W - 260) / 2;
      ctx.save();
      ctx.font = '900 54px Cairo, Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.lineWidth = 10;
      ctx.strokeText('بانتظار بدء الجولة…', idleX, H / 2 + 60);
      ctx.fillText('بانتظار بدء الجولة…', idleX, H / 2 + 60);
      /* في وضع المشاهد الجولة تبدأ تلقائياً، فلا نطلب ضغط زر مخفي */
      if (!isLiveView) {
        ctx.font = '700 34px Cairo, Tahoma, sans-serif';
        ctx.strokeText('اضغط «عرض تلقائي»', idleX, H / 2 + 120);
        ctx.fillStyle = 'rgba(255,212,121,.9)';
        ctx.fillText('اضغط «عرض تلقائي»', idleX, H / 2 + 120);
      }
      ctx.restore();
    }
  }

  /* -------------------------------------------------- 6) واجهة الشاشة */
  const $ = (id) => document.getElementById(id);
  const el = {
    coins1: $('coins1'), coins2: $('coins2'),
    hp1: $('hp1'), hp2: $('hp2'),
    clock: $('clock'), phaseLabel: $('phaseLabel'),
    giftBar: $('giftBar'), feed: $('feed'),
    result: $('result'), resultTitle: $('resultTitle'), resultSub: $('resultSub'),
    top1: $('top1'), top2: $('top2'), topCoins1: $('topCoins1'), topCoins2: $('topCoins2'),
    nextIn: $('nextIn'), soundBtn: $('soundBtn'), demoBtn: $('demoBtn'),
    sup1: $('sup1'), sup2: $('sup2'), supC1: $('supC1'), supC2: $('supC2')
  };

  function renderGiftBar() {
    el.giftBar.innerHTML = '';
    state.mapping.slice(0, 7).forEach((g) => {
      const div = document.createElement('div');
      div.className = 'gift-card';
      const unitName = g.effect === 'heal' ? 'علاج' : g.effect === 'speed' ? 'تسريع'
        : (g.strike && g.strike !== 'none' && STRIKES[g.strike] ? STRIKES[g.strike].name
        : (UNITS[g.unit] ? UNITS[g.unit].name : ''));
      const ico = document.createElement('span'); ico.className = 'ico'; ico.textContent = g.icon || '🎁';
      const txt = document.createElement('span'); txt.className = 'txt';
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = g.name;
      const qt = document.createElement('span'); qt.className = 'qt';
      qt.textContent = (g.effect === 'none' || !g.effect) ? (g.count + ' ' + unitName) : unitName;
      const price = document.createElement('span'); price.className = 'price'; price.textContent = '🪙 ' + fmt(g.coins);
      txt.appendChild(nm); txt.appendChild(qt);
      div.appendChild(ico); div.appendChild(txt); div.appendChild(price);
      el.giftBar.appendChild(div);
    });
  }

  function renderFeed() {
    el.feed.innerHTML = '';
    state.feed.slice(0, 4).forEach((f) => {
      const d = document.createElement('div');
      d.className = 'feed-item' + (f.team ? ' t' + f.team : '');
      d.textContent = f.text;
      el.feed.appendChild(d);
    });
  }

  function updateHud() {
    const a = state.teams[1], b = state.teams[2];
    el.coins1.textContent = fmt(a.coins);
    el.coins2.textContent = fmt(b.coins);
    el.hp1.style.width = clamp((a.hp / CASTLE_HP) * 100, 0, 100) + '%';
    el.hp2.style.width = clamp((b.hp / CASTLE_HP) * 100, 0, 100) + '%';
    const secs = Math.max(0, Math.ceil(state.timeLeft));
    el.clock.textContent = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
    if (window.__DBG) {
      const c1 = state.units.filter((u) => u.team === 1 && !u.dying).length;
      const c2 = state.units.filter((u) => u.team === 2 && !u.dying).length;
      const f1 = state.units.find((u) => u.team === 1);
      window.__DBG.textContent = 'DBG phase=' + state.phase + ' t=' + state.time.toFixed(1) +
        ' u1=' + c1 + ' u2=' + c2 + ' q=' + state.spawnQueue.length +
        ' hp1=' + Math.round(state.teams[1].hp) + ' hp2=' + Math.round(state.teams[2].hp) +
        ' x1=' + (f1 ? Math.round(f1.x) : -1);
    }
    const tp1 = topSupporter(1), tp2 = topSupporter(2);
    el.sup1.textContent = tp1 ? tp1.user : '—';
    el.sup2.textContent = tp2 ? tp2.user : '—';
    el.supC1.textContent = (tp1 ? fmt(tp1.coins) : '0') + ' 🪙';
    el.supC2.textContent = (tp2 ? fmt(tp2.coins) : '0') + ' 🪙';
    el.phaseLabel.textContent = state.phase === 'running' ? (state.speed > 1 ? 'الجولة جارية ×' + state.speed : 'الجولة جارية')
      : state.phase === 'countdown' ? 'استعد…' : state.phase === 'result' ? 'النتيجة' : 'بانتظار البدء';
  }

  function showResult(r) {
    el.resultTitle.className = 'result-title ' + (r.winner === 1 ? 'win1' : r.winner === 2 ? 'win2' : 'draw');
    el.resultTitle.textContent = r.winner ? (TEAMS[r.winner].name + ' فاز!') : 'تعادل';
    el.resultSub.textContent = r.reason === 'castle'
      ? 'القلعة سقطت بعد ' + fmt(state.roundLength - state.timeLeft) + ' ثانية'
      : 'انتهى الوقت — ' + fmt(state.teams[1].coins) + ' مقابل ' + fmt(state.teams[2].coins) + ' 🪙';
    el.top1.textContent = r.top1 ? r.top1.user : '—';
    el.top2.textContent = r.top2 ? r.top2.user : '—';
    el.topCoins1.textContent = r.top1 ? fmt(r.top1.coins) + ' 🪙' : '0';
    el.topCoins2.textContent = r.top2 ? fmt(r.top2.coins) + ' 🪙' : '0';
    el.result.classList.remove('hidden');
  }
  function hideResult() { el.result.classList.add('hidden'); }

  /* ------------------------------------------------------- 7) الحلقة الرئيسية */
  let lastT = performance.now() / 1000;

  function step(dt) {
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.phase = 'running';
        state.timeLeft = state.roundLength;
        feed('الجولة بدأت!', 0);
      }
    } else if (state.phase === 'running') {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) { state.timeLeft = 0; endRound('time'); }
    } else if (state.phase === 'result') {
      state.resultTimer -= dt;
      el.nextIn.textContent = Math.max(0, Math.ceil(state.resultTimer));
      if (state.resultTimer <= 0) resetToIdle();
    }

    if (state.phase === 'running' || state.phase === 'result') {
      pumpSpawns();
      updateCombat(dt);
      updateProjectiles(dt);
      updateStrikes(dt);
    }
    updateParticles(dt);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 3.2);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);

    // شرر من أقسام القلعة المحترقة
    if ((state.phase === 'running' || state.phase === 'result') && Math.random() < dt * 10) {
      [1, 2].forEach((team) => {
        const dmg = 1 - state.teams[team].hp / CASTLE_HP;
        if (dmg > 0.28 && state.particles.length < 380) {
          state.particles.push({
            x: FIELD.castleX[team] + rand(-90, 90), y: FIELD.castleBaseY - rand(300, 520),
            vx: rand(-18, 18), vy: rand(-70, -30), life: rand(0.6, 1.3), max: 1.3,
            color: Math.random() < 0.5 ? '#ffb347' : '#ff7a2b', size: rand(2, 5), grav: -30
          });
        }
      });
    }

    // دخان القلاع المتضررة
    if ((state.phase === 'running' || state.phase === 'result') && Math.random() < dt * 12) {
      [1, 2].forEach((team) => {
        if (state.teams[team].hp / CASTLE_HP < 0.45) {
          state.particles.push({
            x: FIELD.castleX[team] + rand(-70, 70), y: FIELD.castleBaseY - rand(380, 520),
            vx: rand(-14, 14), vy: rand(-40, -18), life: rand(0.7, 1.4), max: 1.4,
            color: 'rgba(60,60,60,.55)', size: rand(6, 14), grav: -8
          });
        }
      });
    }
  }

  let fpsAcc = 0, fpsN = 0, fpsVal = 60, frozen = false, liveIdle = 0;
  function loop() {
    const t = performance.now() / 1000;
    let dt = clamp(t - lastT, 0, 0.06);
    lastT = t;
    state.time += dt;
    const sdt = frozen ? 0 : dt * state.speed;
    step(sdt);
    /* وضع المشاهد: الجولة تبدأ من نفسها (أول جولة وبعد كل نتيجة) */
    if (document.body.classList.contains('live-mode') && state.phase === 'idle') {
      liveIdle += dt;
      if (liveIdle > 4) { liveIdle = 0; startRound(state.roundLength); }
    } else {
      liveIdle = 0;
    }
    drawScene(t);
    fpsAcc += dt; fpsN++;
    if (fpsN >= 30) { fpsVal = Math.round(30 / fpsAcc); fpsAcc = 0; fpsN = 0; }
    requestAnimationFrame(loop);
  }

  /* --------------------------------------------------- الشاشة والتكبير */
  function fit() {
    /* وضع المشاهد: نغطّي الشاشة كاملة (بلا حدود سوداء)؛ وضع المذيع: نحتويها كاملة */
    const live = document.body.classList.contains('live-mode');
    const sx = window.innerWidth / W;
    const sy = window.innerHeight / H;
    const s = live ? Math.max(sx, sy) : Math.min(sx, sy);
    document.documentElement.style.setProperty('--s', s);
    /* --edge: كم بكسل من يمين ويسار المسرح يُقصّ عند ملء الشاشة.
       نُدخل عناصر الواجهة الطرفية بهذا المقدار حتى لا يُقطع أي نص. */
    const shownW = window.innerWidth / s;
    const edge = live ? Math.max(0, (W - shownW) / 2) : 0;
    document.documentElement.style.setProperty('--edge', edge.toFixed(1) + 'px');
  }
  window.addEventListener('resize', fit);

  /* ---------------------------------------------------- 8) الواجهة العامة */
  const bus = (() => {
    try { return new BroadcastChannel('tarikh-battle-v1'); } catch (e) { return null; }
  })();

  function postState() {
    if (!bus) return;
    bus.postMessage({
      t: 'state',
      phase: state.phase,
      timeLeft: state.timeLeft,
      roundLength: state.roundLength,
      speed: state.speed,
      teams: [1, 2].map((i) => ({
        hp: state.teams[i].hp, coins: state.teams[i].coins,
        units: state.units.filter((u) => u.team === i && !u.dying).length,
        top: topSupporter(i)
      }))
    });
  }

  const api = {
    join: (e) => handleJoin(e || {}),
    gift: (e) => handleGift(e || {}),
    control: (cmd, payload) => {
      if (cmd === 'startRound') startRound(payload.duration || state.roundLength);
      else if (cmd === 'endRound') endRound('manual');
      else if (cmd === 'setSpeed') state.speed = clamp(Number(payload.speed) || 1, 0.5, 8);
      else if (cmd === 'setMapping') { state.mapping = payload.mapping; saveMapping(state.mapping); renderGiftBar(); }
      else if (cmd === 'setLive') { if (window.__setLive) window.__setLive(payload || {}); }
      else if (cmd === 'stopLive') { if (window.__stopLive) window.__stopLive(); }
      else if (cmd === 'setCommentary') { if (window.TarikhCommentary) window.TarikhCommentary.setConfig(payload.config || payload); }
      else if (cmd === 'testCommentary') { if (window.TarikhCommentary) window.TarikhCommentary.test(payload.id || 'hp20', { team: payload.team || 2, pct: 20 }); }
    },
    ready: () => { postState(); }
  };

  window.Battle = {
    attachSource(src) {
      if (this._src && this._src.disconnect) this._src.disconnect();
      this._src = src;
      src.connect(api);
    },
    startRound: (d) => startRound(d),
    endRound: () => endRound('manual'),
    join: (user, team) => handleJoin({ user, team }),
    gift: (user, giftId, team, coins) => handleGift({ user, giftId, team, coins }),
    setSpeed: (s) => { state.speed = clamp(Number(s) || 1, 0.5, 8); },
    setMapping: (m) => { state.mapping = m; saveMapping(m); renderGiftBar(); },
    duckAudio: (f) => { try { Sfx.duck(f); } catch (e) { /* تجاهل */ } },
    onEvent(fn) { eventSinks.push(fn); return () => { const i = eventSinks.indexOf(fn); if (i >= 0) eventSinks.splice(i, 1); }; },
    castleHp: CASTLE_HP,
    debugResult() {
      this.debug();
      this.fastForward(28);
      state.teams[2].hp = 0;
      endRound('castle');
    },
    fastForward(sec) {
      const dt = 1 / 30;
      for (let i = 0; i < sec * 30; i++) { state.time += dt; step(dt); }
    },
    debug() {
      startRound(120);
      state.phase = 'running';
      state.countdown = 0;
      state.timeLeft = 120;
      handleJoin({ user: 'أبو حسين', team: 1 });
      handleJoin({ user: 'كرار', team: 2 });
      handleJoin({ user: 'زينب', team: 2 });
      handleGift({ user: 'أبو حسين', giftId: 'g100', team: 1 });
      handleGift({ user: 'كرار', giftId: 'g200', team: 1 });
      handleGift({ user: 'نور', giftId: 'titan', team: 1 });
      handleGift({ user: 'سارة', giftId: 'g500', team: 1 });
      handleGift({ user: 'زينب', giftId: 'g500', team: 2 });
      handleGift({ user: 'حيدر', giftId: 'g2000', team: 2 });
      handleGift({ user: 'علي', giftId: 'g1000', team: 2 });
      handleGift({ user: 'مصطفى', giftId: 'g100', team: 2 });
      handleGift({ user: 'آية', giftId: 'g200', team: 1 });
      handleGift({ user: 'يوسف', giftId: 'g3000', team: 1 });
      this.fastForward(16);
    },
    getMapping: () => state.mapping,
    debugOne(team, type, n) {
      startRound(120);
      state.phase = 'running';
      state.countdown = 0;
      state.timeLeft = 120;
      spawnUnits(team, type, n, 'اختبار');
      this.fastForward(24);
      return state.units.map((u) => u.team + ':' + u.type + ':' + Math.round(u.x) + ':' + Math.round(u.hp));
    },
    getState: () => state,
    toggleDemo,
    launchStrike: (kind, team) => launchStrike(team || 1, kind),
    freeze: () => { frozen = true; },
    unfreeze: () => { frozen = false; },
    debugStrike(kinds, team, ff) {
      if (state.phase === 'idle' || state.phase === 'result') {
        startRound(120); state.phase = 'running'; state.countdown = 0; state.timeLeft = 120;
      }
      const list = String(kinds || 'missile').split(',');
      list.forEach((k, i) => launchStrike(team === 2 ? 2 : (1 + (i % 2)), k.trim()));
      this.fastForward(Number(ff || 0));
      return state.strikes.map((s) => s.kind + '@' + s.t.toFixed(2));
    },
    sfxState: () => ({ muted: Sfx.muted, state: Sfx.ctx && Sfx.ctx.state, loaded: Object.keys(Sfx.buffers), music: !!Sfx.music.src, musicBuf: !!Sfx.music.buf, musicVol: Sfx.music.vol }),
    get strikeCount() { return state.strikes.length; },
    get fps() { return fpsVal; },
    get unitCount() { return state.units.length; }
  };

  /* ------------------------------------------------ عرض تلقائي من الشاشة */
  let demoTimer = null;
  function toggleDemo() {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
      el.demoBtn.textContent = '▶ عرض تلقائي';
      el.demoBtn.classList.remove('on');
      return;
    }
    if (state.phase === 'idle') startRound(120);
    el.demoBtn.textContent = '⏹ إيقاف العرض';
    el.demoBtn.classList.add('on');
    const names = (window.TarikhLive && window.TarikhLive.NAMES) || ['مشاهد'];
    demoTimer = setInterval(() => {
      const team = Math.random() < 0.5 ? 1 : 2;
      const who = names[(Math.random() * names.length) | 0];
      if (Math.random() < 0.4) handleJoin({ user: who, team });
      else {
        const g = state.mapping[(Math.random() * state.mapping.length) | 0];
        handleGift({ user: who, giftId: g.id, team });
      }
    }, 1200);
  }

  /* ------------------------------------------------------------- الإقلاع */
  /* وضع المشاهد: الصوت مفتوح دائماً. المتصفح يمنع التشغيل التلقائي قبل لمسة،
     فنحاول فوراً ثم نستأنف عند أول لمسة/نقرة/مفتاح وعند كل جولة. */
  const LIVE_AUDIO = document.body.classList.contains('live-mode');
  if (LIVE_AUDIO) Sfx.setMuted(false);
  Sfx.init();
  if (LIVE_AUDIO) {
    Sfx.resume();
    Sfx.loadMusic();
    const wakeAudio = () => { Sfx.setMuted(false); Sfx.init(); Sfx.resume(); Sfx.keepMusic(); };
    ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((ev) => {
      document.addEventListener(ev, wakeAudio, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { Sfx.resume(); Sfx.keepMusic(); }
    });
    /* حراسة مستمرة: الموسيقى تعمل طول البث بلا انقطاع */
    setInterval(() => { Sfx.keepMusic(); }, 1500);
  }
  buildBackground();
  buildCastleSprites();
  buildStrikeSprites();
  buildOverlay();
  renderGiftBar();
  renderFeed();
  fit();
  updateHud();
  setInterval(updateHud, 150);
  setInterval(postState, 400);
  requestAnimationFrame(loop);

  // تفعيل الصوت عند أول لمسة/نقرة
  const unlock = () => { Sfx.init(); Sfx.resume(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, unlock, { once: false }));
  el.demoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    Sfx.init(); Sfx.resume();
    toggleDemo();
  });
  el.soundBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    Sfx.init(); Sfx.resume();
    const m = Sfx.toggle();
    el.soundBtn.textContent = m ? '🔇' : '🔊';
    el.soundBtn.classList.toggle('muted', m);
  });
})();
