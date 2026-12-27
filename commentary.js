/* ==========================================================================
   commentary.js — التعليق المباشر (المذيع) لمعركة القلعة
   --------------------------------------------------------------------------
   محرّك نصوص يقرأ حالة الجولة وأحداثها ويكتب سطراً عربياً على الشاشة:
     • نزول القلعة تحت ٥٠٪ وتحت ٢٠٪
     • تقدّم فريق أو خسارته الصدارة
     • هدية كبيرة توصل
     • ضربة تصيب القلعة
     • آخر ٣٠ ثانية وآخر ١٠ ثوانٍ
     • سقوط قلعة (نهاية الجولة)
     • فريق بلا أنصار
     • فريق متأخر كثيراً (نداء للدعم)

   كل نوع له عدة صيغ، تُختار عشوائياً حتى لا تتكرر. السطر يظهر في شريط
   ينزلق من أعلى الميدان، بلون الفريق الذي يتكلم عنه، ويختفي وحده.

   الإعدادات تُحفظ في المتصفح (tarikh-battle:commentary:v1) وتصل من لوحة
   التحكم عبر أمر control:setCommentary — نفس قناة اللعبة الحالية.
   ========================================================================== */
(function (global) {
  'use strict';

  const STORE = 'tarikh-battle:commentary:v1';
  const MAXHP_FALLBACK = 60000;

  /* ---------------------------------------------------------- نصوص افتراضية */
  const DEFAULT_LINES = {
    hp50: [
      'قلعة {team} نزلت تحت النص… وين أنصارها؟',
      '{team} ينزف — شدوا الحيل قبل لا تطيح',
      'نص قلعة {team} راح… منو الشجاع يوقفها؟',
      'القلعة {teamAdj} على نص الطريق للهاوية — هدية وحدة تغيّر كل شي',
      'شوفوا {team}: النص طار، والباقي على وشك'
    ],
    hp20: [
      'القلعة {teamAdj} باقي ٢٠٪… وين أنصارها؟',
      '{team} على الحافة — ٢٠٪ وبس، هدية وتنقذها',
      'قلعة {team} تنادي — باقي ٢٠٪ ما تكفي تصمد',
      'باقي ٢٠٪ لقلعة {team} — إما هدية الحين أو نبكي عليها بعدين',
      '{team} خلصت حيله — ٢٠٪ تفصله عن السقوط'
    ],
    lead: [
      '{team} متقدم — {other} يريد هدية وحدة يقلبها',
      '{team} قلب الطاولة… {other} وين رجاله؟',
      '{team} صار بالصدارة — {other} نايم؟',
      'اللعب انقلب: {team} بالأول و{other} يلهث وراه',
      '{team} سبق… {other} عندكم فرصة وحدة ترجعون'
    ],
    bigGift: [
      '{user} دقّها صح — {gift} إلى {team}!',
      '{gift} من {user}… {team} صار له ظهر',
      'يا سلام! {user} أرسل {gift} إلى {team}',
      '{team} حصل على {gift} من {user} — الجمهور يصفق',
      'هدية ثقيلة! {user} واقف ويا {team}'
    ],
    strike: [
      'صاروخ على قلعة {team}… يا ترى تصمد؟',
      'السماء تنزل نار على {team}!',
      'ضربة مباشرة — قلعة {team} تتزحلق',
      '{team} يتحمل قصف… وين الدفاع؟',
      'قصف على {team} — كل ثانية تحسب'
    ],
    last30: [
      'باقي ٣٠ ثانية، احسموها!',
      'آخر ٣٠ ثانية — منو يقلبها؟',
      '٣٠ ثانية وبس… الهدايا الحين تنفع',
      'الوقت يخلص: {team} متقدم و{other} يريد معجزة'
    ],
    last10: [
      '١٠ ثواني! خلصوا الموضوع',
      'آخر ١٠ ثواني — كل هدية تسوى ذهب',
      'عشر ثواني تفصلنا عن النتيجة — شدوا!',
      '١٠… ٩… لحّقوا قبل لا يطفي الضو'
    ],
    castleDown: [
      'سقطت قلعة {team}! {other} رفع الراية',
      'انتهت — قلعة {team} طاحت و{other} هو المنتصر',
      '{team} انكسر… {other} ياخذ الجولة',
      'القلعة {teamAdj} صارت أنقاض — تحية إلى {other}'
    ],
    noFans: [
      '{team} بلا أنصار… محد واقف وياه؟',
      'شوفوا {team} — لحده، ماكو ولا هدية',
      '{team} ينتظر… وين جمهوره؟',
      'فريق {team} خالي — منو أول واحد يدعمه؟'
    ],
    behind: [
      '{team} متأخر كثير… وين هداياكم؟',
      '{team} يحتاج دفعة — هدية وحدة ترجعه للمعركة',
      '{team} على وشك السقوط — أنصار {team} وينكم؟',
      'لا تخلون {team} يطيح — أرسلوا هديتكم الحين'
    ]
  };

  /* أنواع المشغّلات — تُعرض في لوحة التحكم بهذا الترتيب */
  const TRIGGERS = [
    { id: 'hp50', label: 'القلعة تنزل تحت ٥٠٪', hint: 'لكل فريق، مرة في الجولة' },
    { id: 'hp20', label: 'القلعة تنزل تحت ٢٠٪', hint: 'لكل فريق، مرة في الجولة' },
    { id: 'lead', label: 'فريق يتقدم أو يفقد الصدارة', hint: 'لما يتغير المتصدر' },
    { id: 'bigGift', label: 'هدية كبيرة توصل', hint: 'حسب حد الكوينات تحت' },
    { id: 'strike', label: 'ضربة تصيب القلعة', hint: 'صاروخ، قاذفة، نيووك…' },
    { id: 'last30', label: 'آخر ٣٠ ثانية', hint: 'مرة في الجولة' },
    { id: 'last10', label: 'آخر ١٠ ثواني', hint: 'مرة في الجولة' },
    { id: 'castleDown', label: 'قلعة تسقط', hint: 'نهاية الجولة' },
    { id: 'noFans', label: 'فريق بلا أنصار', hint: 'بعد ٢٠ ثانية من البداية' },
    { id: 'behind', label: 'فريق متأخر — نداء للدعم', hint: 'حسب فرق الصحة' }
  ];

  const DEFAULTS = {
    enabled: true,
    muted: false,
    duration: 4,
    bigGift: 1000,
    cta: true,
    ctaText: 'اكتب ١ أو ٢ للانضمام — وأرسل هديتك للقضاء على العدو',
    voice: true,          // نطق السطور
    voiceMuted: false,    // كتم الصوت فقط (الشريط يبقى)
    voiceVolume: 1,
    voiceRate: 1.12,
    voicePitch: 1.05,
    duck: true,           // خفض المؤثرات أثناء النطق
    lines: DEFAULT_LINES
  };

  /* أولوية كل نوع: الأعلى يقطع السطر الظاهر، والوقتية تسبق غيرها */
  const PRIO = {
    castleDown: 5, last10: 5, hp20: 4, last30: 4,
    hp50: 3, behind: 3, lead: 2, bigGift: 2, strike: 1, noFans: 1
  };
  const QUEUE_MAX = 2;
  const QUEUE_TTL = 5000;      // سطر قديم في الطابور يُهمل
  const PREEMPT_AFTER = 900;   // لا نقطع سطراً قبل أن يُقرأ

  const COOLDOWN = {
    hp50: 22000, hp20: 22000, lead: 18000, bigGift: 9000,
    strike: 12000, last30: 0, last10: 0, castleDown: 0,
    noFans: 0, behind: 40000
  };

  /* ------------------------------------------------------------- أدوات */
  const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function arNum(n) {
    return String(n).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
  }
  const pickOne = (arr) => arr[(Math.random() * arr.length) | 0];
  const TEAM_WORD = { 1: 'الأخضر', 2: 'الأحمر' };
  const TEAM_ADJ = { 1: 'الخضراء', 2: 'الحمراء' };   // لوصف القلعة
  const TEAM_CLASS = { 1: 'c1', 2: 'c2', 0: 'cn' };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    let cfg = null;
    try { cfg = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { cfg = null; }
    const out = Object.assign(clone(DEFAULTS), cfg || {});
    out.lines = Object.assign(clone(DEFAULT_LINES), (cfg && cfg.lines) || {});
    Object.keys(DEFAULT_LINES).forEach((k) => {
      if (!Array.isArray(out.lines[k]) || !out.lines[k].length) out.lines[k] = DEFAULT_LINES[k].slice();
    });
    return out;
  }
  function save(cfg) {
    try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { /* تجاهل */ }
  }

  let cfg = load();

  /* قناة واحدة مع اللوحة: نبلّغها بآخر سطر ظهر (للمعاينة عندها) */
  let bus = null;
  try { bus = new BroadcastChannel('tarikh-battle-v1'); } catch (e) { bus = null; }
  function postBus(text) {
    if (!bus) return;
    try { bus.postMessage({ t: 'commentary', text: text }); } catch (e) { /* تجاهل */ }
  }

  /* ------------------------------------------------------------- الحالة */
  let mounted = false;
  let banner = null, bannerText = null, ctaEl = null;
  let cur = null;                       // {text, team, until}
  const queue = [];
  const lastFire = {};
  const firedRound = {};                // مشغّلات تُطلق مرة واحدة في الجولة
  let lastLeader = 0;
  let roundStartedAt = 0;
  let pollTimer = null;

  function teamWord(t) { return TEAM_WORD[t] || ''; }

  function render(tpl, vars) {
    return String(tpl)
      .replace(/\{team\}/g, vars.team != null ? teamWord(vars.team) : '')
      .replace(/\{teamAdj\}/g, vars.team != null ? (TEAM_ADJ[vars.team] || '') : '')
      .replace(/\{other\}/g, vars.other != null ? teamWord(vars.other) : '')
      .replace(/\{pct\}/g, vars.pct != null ? arNum(vars.pct) + '٪' : '')
      .replace(/\{user\}/g, vars.user || 'أحد المشاهدين')
      .replace(/\{gift\}/g, vars.gift || 'هدية')
      .replace(/\{amount\}/g, vars.amount != null ? arNum(vars.amount) : '');
  }


  /* ------------------------------------------------------------- الصوت */
  /* نطق السطور بصوت المتصفح، مع تفضيل صوت عربي: ar-SA ثم ar-EG ثم ar-IQ */
  const VOICE_ORDER = ['ar-sa', 'ar-eg', 'ar-iq'];
  const Voice = {
    synth: (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null,
    voice: null,
    tried: false,
    speaking: false,
    pending: null,
    timer: null,

    list() {
      if (!this.synth || !this.synth.getVoices) return [];
      try { return this.synth.getVoices() || []; } catch (e) { return []; }
    },
    pick() {
      this.tried = true;
      const vs = this.list();
      let best = null, bestRank = 99;
      for (let i = 0; i < vs.length; i++) {
        const lang = String(vs[i].lang || '').toLowerCase().replace('_', '-');
        if (lang.indexOf('ar') !== 0) continue;
        let rank = VOICE_ORDER.indexOf(lang);
        if (rank < 0) rank = 3;                       // أي صوت عربي آخر
        if (rank < bestRank) { bestRank = rank; best = vs[i]; }
      }
      this.voice = best;
      return best;
    },
    info() {
      if (!this.synth) return { supported: false, arabic: false, name: '', lang: '', count: 0 };
      if (!this.tried || !this.voice) this.pick();
      const v = this.voice;
      return {
        supported: true, arabic: !!v, name: v ? v.name : '', lang: v ? v.lang : '',
        count: this.list().length
      };
    },
    duck(on) {
      if (!cfg.duck) return;
      if (global.Battle && global.Battle.duckAudio) global.Battle.duckAudio(on ? 0.4 : 1);
    },
    stop() {
      this.pending = null;
      if (this.timer) { clearTimeout(this.timer); this.timer = null; }
      if (this.synth) { try { this.synth.cancel(); } catch (e) {} }
      if (this.speaking) { this.speaking = false; this.duck(false); }
    },
    /* urgent = السطر قطع السطر الذي قبله، فنقطع النطق أيضاً */
    say(text, urgent) {
      if (!cfg.enabled || !cfg.voice || cfg.voiceMuted || !this.synth) return false;
      if (!this.voice && !this.pick()) return false;   // لا يوجد صوت عربي على الجهاز
      if (this.speaking) {
        if (!urgent) { this.pending = text; return false; }
        this.stop();
      }
      const synth = this.synth;
      let u;
      try { u = new SpeechSynthesisUtterance(text); } catch (e) { return false; }
      try { u.voice = this.voice; } catch (e) { /* بعض المتصفحات ترفض كائن الصوت */ }
      u.lang = this.voice.lang || 'ar-SA';
      u.rate = Math.min(2, Math.max(0.5, Number(cfg.voiceRate) || 1.12));
      u.pitch = Math.min(2, Math.max(0, Number(cfg.voicePitch) || 1.05));
      u.volume = Math.min(1, Math.max(0, cfg.voiceVolume == null ? 1 : Number(cfg.voiceVolume)));
      const self = this;
      u.onstart = function () { self.speaking = true; self.duck(true); };
      const done = function () {
        self.speaking = false;
        self.duck(false);
        if (self.timer) { clearTimeout(self.timer); self.timer = null; }
        const nx = self.pending; self.pending = null;
        if (nx) self.say(nx, false);
      };
      u.onend = done;
      u.onerror = done;
      try { synth.speak(u); } catch (e) { return false; }
      // شبكة أمان: بعض المتصفحات لا تُطلق onend
      const est = Math.max(1200, Math.min(9000, text.length * 95));
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(function () { if (self.speaking) done(); }, est);
      return true;
    },
    sample() {
      return 'القلعة الحمراء باقي ٢٠ بالمئة… وين أنصارها؟';
    }
  };
  if (Voice.synth && Voice.synth.addEventListener) {
    Voice.synth.addEventListener('voiceschanged', function () { Voice.pick(); });
  }

  /* ------------------------------------------------------------- العرض */
  function mount() {
    if (mounted) return;
    const stage = document.getElementById('stage');
    if (!stage) return;

    ctaEl = document.createElement('div');
    ctaEl.id = 'cta';
    ctaEl.textContent = cfg.ctaText;
    stage.appendChild(ctaEl);

    banner = document.createElement('div');
    banner.id = 'commentary';
    banner.className = 'hidden';
    bannerText = document.createElement('div');
    bannerText.className = 'cb';
    banner.appendChild(bannerText);
    stage.appendChild(banner);

    mounted = true;
    applyCta();
  }

  /* شرح اللعبة لمشاهد جديد: يُعرض على الشاشة في وضع المشاهد (?live=) */
  const LIVE_RULES =
    'اكتب ١ للفريق الأخضر أو ٢ للفريق الأحمر في التعليقات · ' +
    'أرسل هدية تقاتل مع فريقك · أول فريق يهدم قلعة الخصم يفوز';

  function isLive() {
    return document.body.classList.contains('live-mode');
  }

  function applyCta() {
    if (!ctaEl) return;
    ctaEl.textContent = isLive() ? LIVE_RULES : cfg.ctaText;
    ctaEl.classList.toggle('rules', isLive());
    ctaEl.classList.toggle('hidden', !cfg.cta || cfg.muted || !cfg.enabled);
  }

  function showNow(text, team, prio, preempt) {
    if (!banner) return;
    bannerText.textContent = text;
    bannerText.className = 'cb ' + (TEAM_CLASS[team] || 'cn');
    banner.classList.remove('hidden');
    // إعادة تشغيل حركة الانزلاق
    banner.classList.remove('in');
    void banner.offsetWidth;
    banner.classList.add('in');
    // حجم الخط يتكيف مع طول السطر حتى يبقى مقروءاً ولا يغطي الميدان
    const len = text.length;
    bannerText.style.fontSize = (len > 92 ? 36 : len > 66 ? 42 : len > 44 ? 48 : 54) + 'px';
    cur = { text: text, team: team, prio: prio || 1, started: performance.now(), until: performance.now() + cfg.duration * 1000 };
    postBus(text);
    Voice.say(text, !!preempt);
  }

  function hideNow() {
    if (!banner) return;
    banner.classList.remove('in');
    banner.classList.add('out');
    setTimeout(() => {
      if (!cur) { banner.classList.add('hidden'); banner.classList.remove('out'); }
    }, 320);
  }

  function show(id, vars) {
    if (!cfg.enabled || cfg.muted) return false;
    const bank = cfg.lines[id];
    if (!bank || !bank.length) return false;
    const text = render(pickOne(bank), vars || {});
    if (cur && cur.text === text) return false;      // لا تكرر نفس السطر
    const team = vars && vars.team != null ? vars.team : 0;
    const prio = PRIO[id] || 1;
    const now = performance.now();
    if (!cur) { showNow(text, team, prio); return true; }
    if (prio > (cur.prio || 1) && now - cur.started >= PREEMPT_AFTER) {
      showNow(text, team, prio, true);
      return true;
    }
    if (queue.some((q) => q.text === text)) return false;
    queue.push({ text: text, team: team, prio: prio, at: now });
    // لو امتلأ الطابور نحذف الأقل أهمية (لا الأقدم) حتى لا يضيع سطر وقته حان
    while (queue.length > QUEUE_MAX) {
      let idx = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].prio < queue[idx].prio) idx = i;
      queue.splice(idx, 1);
    }
    return true;
  }

  function tickBanner() {
    const t = performance.now();
    if (cur && t >= cur.until) { cur = null; hideNow(); }
    if (!cur && queue.length) {
      const now2 = performance.now();
      while (queue.length && now2 - queue[0].at > QUEUE_TTL) queue.shift();
      if (queue.length) {
        const nx = queue.shift();
        showNow(nx.text, nx.team, nx.prio);
      }
    }
  }

  function fire(id, vars) {
    if (!cfg.enabled || cfg.muted) return;
    const now = performance.now();
    if (COOLDOWN[id] && lastFire[id] && now - lastFire[id] < COOLDOWN[id]) return;
    if (show(id, vars)) lastFire[id] = now;
  }

  /* --------------------------------------------------- قراءة حالة اللعبة */
  function gameState() {
    return global.Battle && global.Battle.getState ? global.Battle.getState() : null;
  }
  function maxHp() {
    return (global.Battle && global.Battle.castleHp) || MAXHP_FALLBACK;
  }

  function ratio(st, team) {
    const hp = st.teams[team].hp;
    return Math.max(0, Math.min(1, hp / maxHp()));
  }

  function leaderOf(st) {
    const r1 = ratio(st, 1), r2 = ratio(st, 2);
    if (Math.abs(r1 - r2) < 0.004) {
      const c1 = st.teams[1].coins, c2 = st.teams[2].coins;
      if (c1 === c2) return 0;
      return c1 > c2 ? 1 : 2;
    }
    return r1 > r2 ? 1 : 2;
  }

  function poll() {
    tickBanner();
    const st = gameState();
    if (!st || st.phase !== 'running') return;

    // تحت ٥٠٪ وتحت ٢٠٪
    [1, 2].forEach((team) => {
      const r = ratio(st, team);
      // القلعة التي تنزل تحت ٢٠٪ مباشرة تقول سطر العشرين فقط، لا سطرين معاً
      if (r < 0.2 && !firedRound['hp20:' + team]) {
        firedRound['hp20:' + team] = true;
        firedRound['hp50:' + team] = true;
        fire('hp20', { team: team, pct: Math.round(r * 100) });
      } else if (r < 0.5 && !firedRound['hp50:' + team]) {
        firedRound['hp50:' + team] = true;
        fire('hp50', { team: team, pct: Math.round(r * 100) });
      }
    });

    // الصدارة
    const lead = leaderOf(st);
    if (lead && lead !== lastLeader) {
      lastLeader = lead;
      fire('lead', { team: lead, other: lead === 1 ? 2 : 1 });
    }

    // الوقت
    const tl = st.timeLeft;
    // لو دخلنا العشر ثواني مباشرة، نقول سطر العشر فقط
    if (tl <= 10 && !firedRound.last10) {
      firedRound.last10 = true;
      firedRound.last30 = true;
      fire('last10', {});
    } else if (tl <= 30 && !firedRound.last30) {
      firedRound.last30 = true;
      const l = leaderOf(st);
      fire('last30', { team: l || 1, other: l === 2 ? 1 : 2 });
    }

    // فريق بلا أنصار (بعد ٢٠ ثانية)
    const elapsed = st.roundLength - tl;
    if (elapsed >= 20) {
      [1, 2].forEach((team) => {
        if (!firedRound['fans:' + team] && st.teams[team].supporters.size === 0) {
          firedRound['fans:' + team] = true;
          fire('noFans', { team: team });
        }
      });
    }

    // فريق متأخر — نداء للدعم
    [1, 2].forEach((team) => {
      const other = team === 1 ? 2 : 1;
      if (ratio(st, team) < 0.35 && ratio(st, other) > 0.6) fire('behind', { team: team });
    });
  }

  /* ------------------------------------------------------------- الأحداث */
  function onEvent(type, data) {
    data = data || {};
    if (type === 'roundStart') {
      Object.keys(firedRound).forEach((k) => delete firedRound[k]);
      Object.keys(lastFire).forEach((k) => delete lastFire[k]);
      lastLeader = 0;
      roundStartedAt = performance.now();
      queue.length = 0;
      Voice.stop();
      if (cur) { cur = null; hideNow(); }
      return;
    }
    if (!cfg.enabled || cfg.muted) return;
    if (type === 'gift') {
      if ((data.value || 0) >= cfg.bigGift) {
        fire('bigGift', { team: data.team, user: data.user, gift: data.gift, amount: data.value });
      }
    } else if (type === 'impact') {
      fire('strike', { team: data.target });
    } else if (type === 'result') {
      const r = data.result || {};
      if (r.winner) fire('castleDown', { team: r.winner === 1 ? 2 : 1, other: r.winner });
    }
  }

  /* ------------------------------------------------------------ الواجهة */
  function attach() {
    mount();
    if (global.Battle && global.Battle.onEvent) global.Battle.onEvent(onEvent);
    if (!pollTimer) pollTimer = setInterval(poll, 250);
    applyCta();
  }

  function setConfig(next, persist) {
    cfg = Object.assign(load(), next || {});
    if (next && next.lines) cfg.lines = Object.assign(clone(DEFAULT_LINES), next.lines);
    Object.keys(DEFAULT_LINES).forEach((k) => {
      if (!Array.isArray(cfg.lines[k]) || !cfg.lines[k].length) cfg.lines[k] = DEFAULT_LINES[k].slice();
    });
    if (persist !== false) save(cfg);
    if (!cfg.enabled || !cfg.voice || cfg.voiceMuted) Voice.stop();
    applyCta();
    if (cur) cur.until = performance.now() + cfg.duration * 1000;
    return cfg;
  }

  global.TarikhCommentary = {
    attach: attach,
    setConfig: setConfig,
    getConfig: () => clone(cfg),
    resetLines: () => { cfg.lines = clone(DEFAULT_LINES); save(cfg); return cfg; },
    defaults: () => clone(DEFAULTS),
    triggers: TRIGGERS,
    /* للتجربة من اللوحة أو من وحدة التحكم */
    test: (id, vars) => { lastFire[id] = 0; firedRound[id] = false; return fire(id, vars || { team: 2 }); },
    current: () => (cur ? cur.text : null),
    voiceInfo: () => Voice.info(),
    speakTest: (text) => Voice.say(text || Voice.sample(), true),
    stopVoice: () => Voice.stop(),
    _poll: poll
  };
})(window);
