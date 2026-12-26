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
    cavalry:  { key: 'cavalry',  name: 'فارس', hp: 720, dmg: 24, speed: 108, range: 56, cd: 0.5,  scale: 1.38, castle: 2.0, kind: 'melee' },
    siege:    { key: 'siege',    name: 'منجنيق', hp: 1100, dmg: 55, speed: 26, range: 340, cd: 3.2, scale: 1.05, castle: 4.0, kind: 'ranged', proj: 'boulder', splash: 85 },
    ogre:     { key: 'ogre',     name: 'غول', hp: 2400, dmg: 52, speed: 40, range: 60, cd: 0.95, scale: 1.38, castle: 5.0, kind: 'melee' },
    titan:    { key: 'titan',    name: 'تيتان', hp: 6500, dmg: 130, speed: 34, range: 76, cd: 0.85, scale: 1.62, castle: 9.0, kind: 'melee', splash: 100 }
  };

  const CASTLE_HP = 60000;

  const DEFAULT_GIFTS = [
    { id: 'rose',  icon: '🌹', name: 'وردة',        coins: 1,    unit: 'infantry', count: 8,  effect: 'none' },
    { id: 'g100',  icon: '🎁', name: 'هدية 100',    coins: 100,  unit: 'infantry', count: 30, effect: 'none' },
    { id: 'g200',  icon: '🏹', name: 'هدية 200',    coins: 200,  unit: 'archer',   count: 16, effect: 'none' },
    { id: 'g500',  icon: '🐎', name: 'هدية 500',    coins: 500,  unit: 'cavalry',  count: 12, effect: 'none' },
    { id: 'g1000', icon: '🏰', name: 'هدية 1000',   coins: 1000, unit: 'siege',    count: 6,  effect: 'none' },
    { id: 'ogre',  icon: '👹', name: 'غول 2000',    coins: 2000, unit: 'ogre',     count: 1,  effect: 'none' },
    { id: 'titan', icon: '👑', name: 'تيتان 5000',  coins: 5000, unit: 'titan',    count: 1,  effect: 'none' },
    { id: 'heal',  icon: '💚', name: 'علاج القلعة', coins: 300,  unit: 'none',     count: 0,  effect: 'heal' },
    { id: 'speed', icon: '⚡', name: 'سرعة الهجوم', coins: 400,  unit: 'none',     count: 0,  effect: 'speed' }
  ];

  const STORE_KEY = 'tarikh-battle:mapping:v1';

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
    files: { gift: 'sfx/gift.mp3', clash: 'sfx/clash.mp3', hit: 'sfx/hit.mp3', win: 'sfx/win.mp3', join: 'sfx/join.mp3' },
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
    toggle() { this.muted = !this.muted; return this.muted; }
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

  /* ---- أوامر المذيع/الأحداث ---- */
  function startRound(len) {
    state.roundLength = clamp(Number(len) || 180, 15, 3600);
    state.teams[1] = { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 };
    state.teams[2] = { hp: CASTLE_HP, coins: 0, supporters: new Map(), boostUntil: 0, hitFlash: 0, shake: 0 };
    state.units.length = 0; state.projectiles.length = 0;
    state.spawnQueue.length = 0;
    state.particles.length = 0; state.floaters.length = 0;
    state.feed.length = 0;
    state.timeLeft = state.roundLength;
    state.countdown = 3;
    state.phase = 'countdown';
    state.result = null;
    state.resultTimer = 0;
    renderFeed();
    feed('بدأت الجولة — اكتب 1 أو 2', 0);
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
  }

  function resetToIdle() {
    state.phase = 'idle';
    [1, 2].forEach((t) => { state.teams[t].coins = 0; state.teams[t].supporters.clear(); state.teams[t].hitFlash = 0; });
    state.feed.length = 0;
    renderFeed();
    state.units.length = 0; state.projectiles.length = 0;
    state.spawnQueue.length = 0;
    state.particles.length = 0; state.floaters.length = 0;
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
    } else if (g.unit && g.unit !== 'none') {
      spawnUnits(t, g.unit, (g.count || 1) * mult, user);
    }
    feed((g.icon || '🎁') + ' ' + (user || 'مشاهد') + ' أرسل ' + g.name + ' — ' + fmt(value) + ' 🪙', t);
    Sfx.play('gift', { volume: 0.75, rate: clamp(0.85 + value / 9000, 0.85, 1.3), gap: 0.05 });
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
          if (u.type === 'cavalry' && Math.random() < dt * 6 && state.particles.length < 260) {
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
    sky.addColorStop(0, '#3d6fa8');
    sky.addColorStop(0.45, '#7fb2d8');
    sky.addColorStop(0.8, '#cfe3e4');
    sky.addColorStop(1, '#f2e6c9');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, FIELD.horizon + 80);

    // شمس
    const sun = g.createRadialGradient(760, 250, 10, 760, 250, 300);
    sun.addColorStop(0, 'rgba(255,241,196,.95)');
    sun.addColorStop(0.35, 'rgba(255,224,160,.35)');
    sun.addColorStop(1, 'rgba(255,224,160,0)');
    g.fillStyle = sun;
    g.fillRect(400, 0, 680, 620);

    // سحاب
    g.fillStyle = 'rgba(255,255,255,.5)';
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
    hills(FIELD.horizon - 30, '#7d9fb0', 90, 260);
    hills(FIELD.horizon + 10, '#5f8a63', 70, 200);

    // غابة
    g.fillStyle = '#2f5340';
    for (let x = -40; x < W + 40; x += 34) {
      const h = 90 + Math.sin(x * 0.07) * 34 + Math.random() * 22;
      g.beginPath();
      g.moveTo(x, FIELD.horizon + 46);
      g.lineTo(x + 17, FIELD.horizon + 46 - h);
      g.lineTo(x + 34, FIELD.horizon + 46);
      g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(120,170,120,.35)';
    for (let x = -20; x < W + 20; x += 52) {
      g.beginPath();
      g.moveTo(x, FIELD.horizon + 40);
      g.lineTo(x + 12, FIELD.horizon + 10 - Math.random() * 40);
      g.lineTo(x + 24, FIELD.horizon + 40);
      g.closePath(); g.fill();
    }

    // أرض
    const ground = g.createLinearGradient(0, FIELD.horizon + 40, 0, H);
    ground.addColorStop(0, '#7fae5b');
    ground.addColorStop(0.35, '#6b9c48');
    ground.addColorStop(1, '#3f6a2c');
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
    road.addColorStop(0, 'rgba(190,170,130,.45)');
    road.addColorStop(0.4, 'rgba(196,174,132,.55)');
    road.addColorStop(1, 'rgba(160,138,100,.42)');
    g.fillStyle = road; g.fill();

    // عشب عشوائي
    for (let i = 0; i < 420; i++) {
      const y = rand(FIELD.horizon + 60, H);
      const x = rand(0, W);
      const s = 1 + (y - FIELD.horizon) / 900;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(140,200,110,.5)' : 'rgba(60,110,50,.45)';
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

  function drawCavalry(g, u, t, T) {
    const gallop = u.moving ? Math.sin(t * 12 + u.phase) : 0;
    const bob = u.moving ? Math.abs(Math.sin(t * 12 + u.phase)) * 2.6 : 0;
    g.save();
    g.translate(0, -bob);
    if (u.moving) g.rotate(-0.05 + gallop * 0.02);

    g.strokeStyle = '#3f2a19';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-24, -30);
    g.quadraticCurveTo(-34, -24 + gallop * 3, -30, -14 + gallop * 4);
    g.stroke();

    g.fillStyle = '#7b5230';
    roundRect(g, -26, -34, 48, 20, 10); g.fill();
    g.fillStyle = 'rgba(0,0,0,.16)';
    roundRect(g, -26, -22, 48, 8, 6); g.fill();

    g.fillStyle = '#8a5c36';
    g.beginPath();
    g.moveTo(14, -32); g.lineTo(26, -50); g.lineTo(34, -48); g.lineTo(26, -30); g.closePath(); g.fill();
    g.beginPath();
    g.ellipse(31, -52, 9, 6.5, -0.25, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(27, -57); g.lineTo(29, -64); g.lineTo(32, -58); g.closePath(); g.fill();
    g.fillStyle = '#1b120a';
    g.beginPath(); g.arc(34, -53, 1.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3f2a19'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(16, -33); g.lineTo(26, -49); g.stroke();

    const legs = [[-18, 1], [-8, -1], [8, -1], [16, 1]];
    for (let i = 0; i < legs.length; i++) {
      const lx = legs[i][0], ph = legs[i][1];
      const sw = Math.sin(t * 12 + u.phase + ph * 1.6) * (u.moving ? 6 : 0);
      g.save();
      g.translate(lx, -16);
      g.rotate(sw * 0.09);
      g.fillStyle = '#5c3d24';
      g.fillRect(-2.6, 0, 5.2, 16);
      g.fillStyle = '#2b1c10';
      g.fillRect(-3.4, 13, 6.8, 4);
      g.restore();
    }

    g.fillStyle = T.dark;
    roundRect(g, -10, -40, 22, 10, 4); g.fill();

    g.fillStyle = T.main;
    roundRect(g, -8, -62, 16, 24, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.fillRect(-8, -58, 16, 3);
    g.fillStyle = T.main;
    roundRect(g, 2, -58, 12, 6, 3); g.fill();
    g.fillStyle = SKIN;
    g.beginPath(); g.arc(-1, -68, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c3cad2';
    g.beginPath(); g.arc(-1, -69, 8.2, Math.PI, Math.PI * 2); g.fill();
    g.fillStyle = T.trim;
    g.fillRect(-9, -70, 16, 2.8);
    g.fillStyle = T.main;
    g.beginPath(); g.moveTo(-9, -69); g.lineTo(-14, -58); g.lineTo(-6, -62); g.closePath(); g.fill();

    g.strokeStyle = '#6b4a2a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-4, -50); g.lineTo(30, -84); g.stroke();
    g.fillStyle = '#e4ebf1';
    g.beginPath(); g.moveTo(30, -84); g.lineTo(37, -93); g.lineTo(26, -88); g.closePath(); g.fill();
    g.fillStyle = T.dark;
    g.beginPath(); g.ellipse(-9, -52, 5.5, 8, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = T.light; g.lineWidth = 1.4; g.stroke();

    g.restore();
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

  function drawOgre(g, u, t, T) {
    const sway = u.moving ? Math.sin(t * 6 + u.phase) * 2.4 : Math.sin(t * 2 + u.phase) * 0.8;
    // ساقان
    g.fillStyle = '#6f8a54';
    g.fillRect(-12, -20, 9, 20);
    g.fillRect(4, -20, 9, 20);
    // جسم محدب
    g.fillStyle = '#7d9a5e';
    g.beginPath(); g.ellipse(0, -40 + sway * 0.3, 22, 24, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.beginPath(); g.ellipse(6, -36 + sway * 0.3, 15, 20, 0, 0, Math.PI * 2); g.fill();
    // أزرع
    g.strokeStyle = '#6f8a54'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-16, -46); g.lineTo(-26, -24 + sway); g.stroke();
    g.beginPath(); g.moveTo(16, -46); g.lineTo(24, -30 - sway); g.stroke();
    g.lineCap = 'butt';
    // رأس
    g.fillStyle = '#86a464';
    g.beginPath(); g.ellipse(2, -66 + sway * 0.5, 12, 11, 0, 0, Math.PI * 2); g.fill();
    // عينان
    g.fillStyle = '#ffd34d';
    g.beginPath(); g.arc(7, -68 + sway * 0.5, 2.4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(-2, -68 + sway * 0.5, 2.4, 0, Math.PI * 2); g.fill();
    // أنياب
    g.fillStyle = '#f4f0e4';
    g.beginPath(); g.moveTo(8, -58); g.lineTo(11, -50); g.lineTo(5, -56); g.closePath(); g.fill();
    // مئزر بلون الفريق
    g.fillStyle = T.dark;
    roundRect(g, -14, -28, 28, 12, 3); g.fill();
    // هراوة
    g.strokeStyle = '#5a4326'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(24, -32 - sway); g.lineTo(34, -62 - sway); g.stroke();
    g.fillStyle = '#6b5232';
    g.beginPath(); g.ellipse(35, -66 - sway, 8, 10, 0.3, 0, Math.PI * 2); g.fill();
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
    infantry: drawInfantry, archer: drawArcher, cavalry: drawCavalry,
    siege: drawSiege, ogre: drawOgre, titan: drawTitan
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
    if ((u.type === 'ogre' || u.type === 'titan') && u.hp < u.maxHp && !u.dying) {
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
      const yy = u.y - (u.type === 'titan' ? 172 : u.type === 'ogre' ? 112 : 84) * u.scale;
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

    // الوحدات مرتّبة حسب العمق
    const sorted = state.units.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < sorted.length; i++) drawUnit(ctx, sorted[i], t);
    drawLabels(ctx);
    drawProjectiles(ctx);
    drawParticles(ctx);

    // العد التنازلي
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
      ctx.save();
      ctx.font = '900 54px Cairo, Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.lineWidth = 10;
      ctx.strokeText('بانتظار بدء الجولة', W / 2, H / 2 + 60);
      ctx.fillText('بانتظار بدء الجولة', W / 2, H / 2 + 60);
      ctx.font = '700 34px Cairo, Tahoma, sans-serif';
      ctx.strokeText('اضغط «عرض تلقائي»', W / 2, H / 2 + 120);
      ctx.fillStyle = 'rgba(255,212,121,.9)';
      ctx.fillText('اضغط «عرض تلقائي»', W / 2, H / 2 + 120);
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
        : (UNITS[g.unit] ? UNITS[g.unit].name : '');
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
    }
    updateParticles(dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);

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

  let fpsAcc = 0, fpsN = 0, fpsVal = 60;
  function loop() {
    const t = performance.now() / 1000;
    let dt = clamp(t - lastT, 0, 0.06);
    lastT = t;
    state.time += dt;
    const sdt = dt * state.speed;
    step(sdt);
    drawScene(t);
    fpsAcc += dt; fpsN++;
    if (fpsN >= 30) { fpsVal = Math.round(30 / fpsAcc); fpsAcc = 0; fpsN = 0; }
    requestAnimationFrame(loop);
  }

  /* --------------------------------------------------- الشاشة والتكبير */
  function fit() {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    document.documentElement.style.setProperty('--s', s);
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
      handleGift({ user: 'حيدر', giftId: 'ogre', team: 2 });
      handleGift({ user: 'علي', giftId: 'g1000', team: 2 });
      handleGift({ user: 'مصطفى', giftId: 'g100', team: 2 });
      handleGift({ user: 'آية', giftId: 'g200', team: 1 });
      handleGift({ user: 'يوسف', giftId: 'ogre', team: 1 });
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
  Sfx.init();
  buildBackground();
  buildCastleSprites();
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
