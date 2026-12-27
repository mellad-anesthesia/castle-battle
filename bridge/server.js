'use strict';

/* ==========================================================================
   جسر معركة القلعة — يقرأ بث تيك توك ويكتب الأحداث إلى Supabase
   --------------------------------------------------------------------------
   • يتصل بغرفة بث عامة باسم المستخدم فقط (مكتبة tiktok-live-connector، MIT).
   • لا باسورد، لا كوكيز، لا تسجيل دخول، ولا قراءة أي شيء غير أحداث الغرفة العامة.
   • يكتب إلى جدول live_events (انضمام/هدايا) وجدول live_status (حالة الاتصال).
   • اللعبة واللوحة تقرآن من Supabase، فما يحتاجان يكونون على نفس الجهاز.

   متغيرات البيئة:
     TIKTOK_USERNAME  اسم حساب البث بلا @            (مطلوب)
     SUPABASE_URL     https://xxxx.supabase.co       (مطلوب)
     SUPABASE_KEY     المفتاح السري (service_role)    (مطلوب — سري، لا يُنشر)
     PORT             منفذ HTTP (الافتراضي 8080)
     DEFAULT_TEAM     فريق الهدايا لمن لم يكتب 1 أو 2 (1)
     STREAK_MODE      single (الكومبو مرة واحدة) | scaled
     SIMULATE_TOKEN   مفتاح اختياري لتفعيل /simulate للتجربة بدون بث
     MOCK=1           تشغيل بدون تيك توك (للتجربة فقط)
   ========================================================================== */

const http = require('http');
const { loadConfig, validate } = require('./config');
const { SupabaseSink } = require('./sink');
const { createBridge } = require('./bridge');
const { createConnection, isOfflineError } = require('./connector');
const ttproxy = require('./ttproxy');

const cfg = loadConfig();
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

const state = {
  status: 'starting',      // starting | connecting | connected | offline | error | stopped
  message: '',
  startedAt: Date.now(),
  roomId: null,
  viewers: 0,
  reconnects: 0,
  lastStatusWrite: 0
};

const sink = new SupabaseSink({ url: cfg.supabaseUrl, key: cfg.supabaseKey, room: cfg.room, log });

const bridge = createBridge({
  sink,
  defaultTeam: cfg.defaultTeam,
  streakMode: cfg.streakMode,
  streakWindowMs: cfg.streakWindowMs,
  log
});

async function publishStatus(status, message = '') {
  state.status = status;
  state.message = message;
  state.lastStatusWrite = Date.now();
  await sink.setStatus(status, { message: message || null, viewers: state.viewers });
}

/* --------------------------------------------------------------- الاتصال */
let connection = null;
let stopping = false;

function attach(conn) {
  conn.on('connected', (st) => {
    state.roomId = (st && st.roomId) || null;
    state.reconnects = 0;
    log('✅ متصل بالغرفة ' + (state.roomId || ''));
    publishStatus('connected');
  });

  conn.on('chat', (msg) => { try { bridge.onChat(msg); } catch (e) { log('خطأ في تعليق:', e.message); } });
  conn.on('gift', (msg) => { try { bridge.onGift(msg); } catch (e) { log('خطأ في هدية:', e.message); } });
  // لايكات ومتابعات ومشاركات: تُتجاهل الآن (كما هو مطلوب)
  conn.on('like', () => bridge.onIgnored('like'));
  conn.on('follow', () => bridge.onIgnored('follow'));
  conn.on('share', () => bridge.onIgnored('share'));

  conn.on('roomUser', (msg) => {
    const n = Number(msg && (msg.total != null ? msg.total : msg.totalUser));
    if (Number.isFinite(n) && n >= 0) state.viewers = n;
  });

  conn.on('streamEnd', () => { log('انتهى البث.'); publishStatus('offline', 'انتهى البث'); });
  conn.on('disconnected', (info) => { log('انقطع الاتصال.', info && info.reason || ''); });
  conn.on('error', (err) => {
    let msg = err && err.message ? err.message
      : err && err.code ? String(err.code)
        : typeof err === 'string' ? err : '';
    if (!msg) { try { msg = JSON.stringify(err).slice(0, 300); } catch (e) { msg = 'خطأ غير معروف'; } }
    log('تنبيه من المكتبة:', String(msg).slice(0, 400));
    if (!/gift/i.test(String(msg))) state.message = String(msg).slice(0, 180);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connectLoop() {
  let backoff = 3000;
  while (!stopping) {
    try {
      await publishStatus('connecting');
      log('الاتصال بـ @' + cfg.username + ' …');
      connection = createConnection(cfg.username, { apiKey: cfg.apiKey, port: cfg.port });
      attach(connection);

      const connState = await connection.connect();
      state.roomId = connState && connState.roomId;
      backoff = 3000;
      if (state.status !== 'connected') await publishStatus('connected');

      // ننتظر حتى ينقطع الاتصال أو ينتهي البث
      await new Promise((resolve) => {
        const done = () => resolve();
        connection.once('disconnected', done);
        connection.once('streamEnd', done);
      });
    } catch (err) {
      const msg = (err && err.message) || String(err);
      if (isOfflineError(err)) {
        log('الحساب مو بالبث — إعادة المحاولة بعد ' + Math.round(cfg.offlineRetryMs / 1000) + 'ث');
        await publishStatus('offline', 'الحساب مو بالبث');
        await sleep(cfg.offlineRetryMs);
        continue;
      }
      log('فشل الاتصال:', msg);
      await publishStatus('error', msg.slice(0, 180));
      backoff = Math.min(60000, backoff * 2);
      await sleep(backoff);
      state.reconnects++;
      continue;
    } finally {
      if (connection && connection.disconnect) {
        try { await connection.disconnect(); } catch (e) { /* تجاهل */ }
      }
      connection = null;
    }
    await sleep(2000);
  }
}

/* ------------------------------------------------------------ HTTP بسيط */
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 100000) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  if (url.pathname === '/' || url.pathname === '/healthz') {
    return send(200, {
      ok: state.status === 'connected',
      service: 'castle-battle-live-bridge',
      room: cfg.room,
      status: state.status,
      message: state.message,
      viewers: state.viewers,
      roomId: state.roomId,
      uptimeSec: Math.round((Date.now() - state.startedAt) / 1000),
      events: { joins: bridge.stats.joins, gifts: bridge.stats.gifts, ignored: bridge.stats.ignored },
      lastEventAt: bridge.stats.lastEventAt,
      supabase: { written: sink.written, queued: sink.queue.length, lastError: sink.lastError }
    });
  }

  /* حقن حدث وهمي للتجربة بدون بث حقيقي — يحتاج SIMULATE_TOKEN */
  if (url.pathname === '/simulate' && req.method === 'POST') {
    if (!cfg.simulateToken) return send(403, { ok: false, error: 'التجربة مقفلة: عيّن SIMULATE_TOKEN أولاً' });
    if (req.headers['x-sim-token'] !== cfg.simulateToken) return send(403, { ok: false, error: 'مفتاح التجربة غلط' });
    const body = await readBody(req);
    const user = { id: body.userId || 'sim-' + (body.user || 'viewer'), nickname: body.user || 'مشاهد تجريبي', uniqueId: body.user || 'sim' };
    if (body.type === 'chat') {
      const row = bridge.onChat({ content: body.text || '', user });
      return send(200, { ok: true, row });
    }
    if (body.type === 'gift') {
      bridge.onGift({
        giftId: body.giftId || 'g-sim',
        gift: { name: body.gift || 'هدية تجريبية', diamondCount: Number(body.coins || 1) },
        repeatCount: Number(body.repeatCount || 1),
        repeatEnd: body.repeatEnd !== false,
        groupId: body.groupId || ('sim-' + Date.now()),
        user
      });
      return send(200, { ok: true });
    }
    return send(400, { ok: false, error: 'type لازم يكون chat أو gift' });
  }

  /* صفحات تيك توك العامة تمر عبر وكيل محلي بترويسات متصفح (انظر ttproxy.js) */
  if (ttproxy.shouldProxy(url.pathname)) return ttproxy.handle(req, res);

  return send(404, { ok: false });
});

/* ------------------------------------------------------------- التشغيل */
async function main() {
  const problems = validate(cfg);
  if (problems.length) {
    log('⚠️  إعدادات ناقصة: ' + problems.join(' · '));
    state.status = 'error';
    state.message = problems.join(' · ');
  }

  const check = await sink.selfTest();
  if (!check.ok) log('⚠️  Supabase: ' + check.message);
  else log('✅ Supabase جاهز');

  await sink.setStatus(problems.length ? 'error' : 'connecting', { message: problems[0] || null });

  setInterval(() => {
    // نبضة: تُبقي updated_at حديثاً حتى تعرف اللوحة أن الجسر حيّ
    if (Date.now() - state.lastStatusWrite > cfg.heartbeatMs) {
      sink.setStatus(state.status, { message: state.message || null, viewers: state.viewers });
      state.lastStatusWrite = Date.now();
    }
  }, Math.max(5000, cfg.heartbeatMs / 2)).unref();

  setInterval(() => sink.prune(cfg.pruneMinutes), 15 * 60000).unref();

  if (cfg.mock) {
    log('وضع التجربة (MOCK=1): لا اتصال بتيك توك. استخدم /simulate لحقن أحداث.');
    await publishStatus('offline', 'وضع التجربة');
  } else if (!problems.length) {
    connectLoop();
  }

  server.listen(cfg.port, () => log('الجسر يعمل على المنفذ ' + cfg.port + ' — الغرفة: ' + cfg.room));
}

process.on('SIGTERM', async () => {
  stopping = true;
  log('إيقاف…');
  if (connection && connection.disconnect) { try { await connection.disconnect(); } catch (e) { /* تجاهل */ } }
  await sink.setStatus('stopped', { message: 'توقف الجسر' });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
});

if (require.main === module) main();

module.exports = { state, bridge, sink, server };
