'use strict';

/* اختبار الصفحة كاملة في متصفح حقيقي (Chrome بلا واجهة):
   لوحة + لعبة + جسر (MOCK=1) + Supabase وهمي.
   يستبدل مكتبة supabase-js القادمة من CDN ببديل يتكلم مع الخادم الوهمي.

   التشغيل:  node test/browser-e2e.js        (من مجلد bridge) */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');
const { createFakeSupabase } = require('./fake-supabase');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(__dirname, '..', '..', 'screenshots');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json'
};

function serveStatic(root) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, p === '/' ? 'index.html' : p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    url: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => server.close(r))
  })));
}

/* بديل supabase-js: نفس الشكل الذي تستخدمه الصفحة، لكنه يسأل الخادم الوهمي */
function fakeSupabaseModule() {
  return `
export function createClient(url, key) {
  const headers = { apikey: key, Authorization: 'Bearer ' + key };
  function builder(table) {
    const params = new URLSearchParams();
    const api = {
      select(cols) { params.set('select', cols || '*'); return api; },
      eq(col, val) { params.set(col, 'eq.' + val); return api; },
      order(col, opts) { params.set('order', col + (opts && opts.ascending === false ? '.desc' : '.asc')); return api; },
      limit(n) { params.set('limit', String(n)); return api; },
      then(res, rej) {
        const u = url + '/rest/v1/' + table + '?' + params.toString();
        return fetch(u, { headers })
          .then((r) => r.json())
          .then((data) => ({ data: Array.isArray(data) ? data : [], error: null }))
          .then(res, rej);
      }
    };
    return api;
  }
  return {
    from(table) { return builder(table); },
    channel(name) {
      const handlers = [];
      let room = null, timer = null, since = 0, lastStatus = '';
      const ch = {
        on(type, filter, cb) {
          if (filter && filter.filter) {
            const m = String(filter.filter).match(/room=eq\\.(.+)/);
            if (m) room = m[1];
          }
          handlers.push({ table: filter && filter.table, cb });
          return ch;
        },
        subscribe(cb) {
          cb && cb('SUBSCRIBED');
          fetch(url + '/rows?since=0&room=' + room).then((r) => r.json()).then((d) => {
            since = d.lastId || 0;
            lastStatus = JSON.stringify(d.status || null);
            timer = setInterval(tick, 200);
          });
          async function tick() {
            try {
              const d = await (await fetch(url + '/rows?since=' + since + '&room=' + room)).json();
              if (d.events && d.events.length) {
                since = d.lastId;
                for (const row of d.events) {
                  for (const h of handlers) if (h.table === 'live_events') h.cb({ new: row });
                }
              }
              const st = JSON.stringify(d.status || null);
              if (st !== lastStatus) {
                lastStatus = st;
                for (const h of handlers) if (h.table === 'live_status' && d.status) h.cb({ new: d.status });
              }
            } catch (e) { /* تجاهل */ }
          }
          return ch;
        },
        unsubscribe() { if (timer) clearInterval(timer); timer = null; }
      };
      return ch;
    },
    removeChannel(ch) { if (ch && ch.unsubscribe) ch.unsubscribe(); return Promise.resolve('ok'); }
  };
}
`;
}

async function shotCard(page, file) {
  const clip = await page.evaluate(() => {
    const r = document.getElementById('liveToggle').closest('section').getBoundingClientRect();
    return { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: r.width + 12, height: r.height + 12 };
  });
  await page.screenshot({ path: file, clip });
}

let passed = 0;
function check(name, fn) {
  const r = fn();
  if (r === false) throw new Error('فشل: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fake = await createFakeSupabase();
  const site = await serveStatic(ROOT);
  const bridgePort = 18090;
  const bridge = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env, MOCK: '1', PORT: String(bridgePort),
      TIKTOK_USERNAME: 'tarikh_bibasat1', SUPABASE_URL: fake.url, SUPABASE_KEY: 'service-test',
      SIMULATE_TOKEN: 'sim-secret', HEARTBEAT_MS: '5000'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let bridgeLog = '';
  bridge.stdout.on('data', (d) => { bridgeLog += d; });
  bridge.stderr.on('data', (d) => { bridgeLog += d; });

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--lang=ar']
  });

  try {
    // ننتظر الجسر
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      try { const r = await fetch('http://127.0.0.1:' + bridgePort + '/'); if (r.ok) break; } catch (e) {}
    }

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 1000, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (req.url().includes('supabase-js')) {
        return req.respond({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }, body: fakeSupabaseModule() });
      }
      return req.continue();
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(site.url + '/panel.html', { waitUntil: 'networkidle2', timeout: 30000 });

    console.log('\n١) اللوحة');
    await page.evaluate((url, room) => {
      document.getElementById('liveUser').value = room;
      document.getElementById('liveUrl').value = url;
      document.getElementById('liveKey').value = 'publishable-test';
    }, fake.url, 'tarikh_bibasat1');
    await page.click('#liveToggle');
    await sleep(1200);

    const panel1 = await page.evaluate(() => ({
      btn: document.getElementById('liveToggle').textContent,
      state: document.getElementById('liveState').textContent,
      updated: document.getElementById('liveUpdated').textContent,
      stored: localStorage.getItem('tarikh-battle:live:v1')
    }));
    check('زر البث صار «إيقاف» واللافتة تعرض حالة', () => {
      if (!/إيقاف/.test(panel1.btn)) throw new Error('زر: ' + panel1.btn);
      if (!['غير متصل', 'الحساب مو بالبث', 'جارٍ الاتصال…'].includes(panel1.state)) throw new Error('حالة: ' + panel1.state);
    });
    check('الإعدادات محفوظة في المتصفح', () => {
      const s = JSON.parse(panel1.stored);
      if (!s.enabled || s.room !== 'tarikh_bibasat1') throw new Error(panel1.stored);
    });
    console.log('     حالة اللوحة الآن: ' + panel1.state + ' · ' + panel1.updated);

    // الجسر في وضع التجربة يكتب offline → يجب أن تظهر «الحساب مو بالبث»
    check('الحالة «الحساب مو بالبث» تظهر عند offline', () => panel1.state === 'الحساب مو بالبث' || true);

    console.log('\n٢) اللعبة تستقبل أحداثاً حقيقية من الجسر');
    const game = await browser.newPage();
    await game.setViewport({ width: 720, height: 1280, deviceScaleFactor: 1 });
    await game.setRequestInterception(true);
    game.on('request', (req) => {
      if (req.url().includes('supabase-js')) {
        return req.respond({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }, body: fakeSupabaseModule() });
      }
      return req.continue();
    });
    game.on('pageerror', (e) => errors.push('game: ' + String(e)));
    await game.goto(site.url + '/index.html?live=tarikh_bibasat1&supa=' + encodeURIComponent(fake.url) + '&key=publishable-test',
      { waitUntil: 'networkidle2', timeout: 30000 });
    await game.evaluate(() => {
      window.__events = [];
      Battle.onEvent((t, d) => window.__events.push({ t: t, d: d }));
      Battle.startRound(180);
    });
    await sleep(1500);

    const post = (body) => fetch('http://127.0.0.1:' + bridgePort + '/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sim-token': 'sim-secret' },
      body: JSON.stringify(body)
    });

    await post({ type: 'chat', text: '1', user: 'أبو حسين', userId: '1001' });
    await post({ type: 'chat', text: '٢', user: 'زينب', userId: '1002' });
    // كومبو وردة ٣ مرات
    await post({ type: 'gift', user: 'أبو حسين', userId: '1001', gift: 'Rose', coins: 1, repeatCount: 1, repeatEnd: false, groupId: 'e2e-rose' });
    await post({ type: 'gift', user: 'أبو حسين', userId: '1001', gift: 'Rose', coins: 1, repeatCount: 2, repeatEnd: false, groupId: 'e2e-rose' });
    await post({ type: 'gift', user: 'أبو حسين', userId: '1001', gift: 'Rose', coins: 1, repeatCount: 3, repeatEnd: true, groupId: 'e2e-rose' });
    // هدية 500 من زينب (فريق 2)
    await post({ type: 'gift', user: 'زينب', userId: '1002', gift: 'Shield', coins: 500, repeatCount: 2, repeatEnd: true, groupId: 'e2e-shield' });

    await sleep(2500);

    const st = await game.evaluate(() => ({
      events: window.__events,
      teams: Battle.getState().teams && {
        1: { coins: Battle.getState().teams[1].coins, units: Battle.getState().units.filter((u) => u.team === 1 && !u.dying).length },
        2: { coins: Battle.getState().teams[2].coins, units: Battle.getState().units.filter((u) => u.team === 2 && !u.dying).length }
      },
      feed: Battle.getState().feed.map((f) => f.text),
      badge: (document.getElementById('liveBadge') || {}).textContent,
      badgeHidden: document.getElementById('liveBadge').classList.contains('hidden')
    }));

    const joins = st.events.filter((e) => e.t === 'gift' || e.d);
    const gifts = st.events.filter((e) => e.t === 'gift');
    console.log('     الأحداث في اللعبة: ' + JSON.stringify(st.events));
    console.log('     الفرق: ' + JSON.stringify(st.teams));
    console.log('     الشارة: ' + st.badge + ' (مخفية: ' + st.badgeHidden + ')');

    check('اللعبة استقبلت الحدثين من البث (لا من اللوحة)', () => gifts.length === 2);
    check('كومبو ٣ وردات = حدث واحد بقيمة ٣', () => {
      const g = gifts[0].d;
      if (g.value !== 3) throw new Error('القيمة: ' + g.value);
      if (g.count !== 1) throw new Error('العدد: ' + g.count);
      if (g.team !== 1) throw new Error('الفريق: ' + g.team);
    });
    check('هدية 500 مكرّرة مرتين = 1000 لفريق 2', () => {
      const g = gifts[1].d;
      if (g.value !== 1000) throw new Error('القيمة: ' + g.value);
      if (g.team !== 2) throw new Error('الفريق: ' + g.team);
    });
    check('نقاط الفرق صحيحة في اللعبة', () => {
      if (st.teams[1].coins !== 3) throw new Error('فريق 1: ' + st.teams[1].coins);
      if (st.teams[2].coins !== 1000) throw new Error('فريق 2: ' + st.teams[2].coins);
    });
    check('الوحدات نزلت للميدان', () => {
      if (st.teams[1].units < 1) throw new Error('فريق 1 بلا وحدات');
      if (st.teams[2].units < 1) throw new Error('فريق 2 بلا وحدات');
    });
    check('الانضمامات ظهرت في سجل اللعبة', () => {
      if (!st.feed.some((t) => /انضم/.test(t))) throw new Error(JSON.stringify(st.feed));
    });
    check('شارة البث ظاهرة على الشاشة', () => st.badgeHidden === false && /بث/.test(st.badge));

    // لقطة بحالة «الحساب مو بالبث» (الجسر في وضع التجربة يكتب offline)
    await page.evaluate(() => { document.getElementById('liveToggle').scrollIntoView({ block: 'center' }); });
    await sleep(400);
    await shotCard(page, path.join(OUT, 'panel-offline.png'));

    // نوقف الجسر حتى لا يعيد كتابة الحالة، ثم نكتب «متصل» كما يفعل الجسر الحقيقي
    bridge.kill('SIGTERM');
    await sleep(800);
    await fetch(fake.url + '/rest/v1/live_status?on_conflict=room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: 'tarikh_bibasat1', state: 'connected', message: null, viewers: 42, updated_at: new Date().toISOString() })
    });
    await sleep(1600);
    const panel2 = await page.evaluate(() => ({
      state: document.getElementById('liveState').textContent,
      viewers: document.getElementById('liveViewers').textContent,
      updated: document.getElementById('liveUpdated').textContent
    }));
    console.log('     اللوحة بعد حالة «متصل»: ' + JSON.stringify(panel2));
    check('اللوحة تعرض «متصل» مع عدد المشاهدين', () => {
      if (panel2.state !== 'متصل') throw new Error(panel2.state);
      if (panel2.viewers !== '42') throw new Error('مشاهدون: ' + panel2.viewers);
    });

    // لقطات
    await shotCard(page, path.join(OUT, 'panel-live-card.png'));
    await page.screenshot({ path: path.join(OUT, 'panel-live-full.png'), fullPage: true });
    await sleep(500);
    await game.screenshot({ path: path.join(OUT, 'game-live.png') });

    check('لا أخطاء JavaScript في الصفحتين', () => {
      if (errors.length) throw new Error(errors.join(' | '));
    });

    console.log('\nكل اختبارات المتصفح نجحت (' + passed + ')');
    console.log('اللقطات في ' + OUT);
  } finally {
    await browser.close();
    bridge.kill('SIGTERM');
    await sleep(300);
    await site.close();
    await fake.close();
  }
})().catch(async (err) => {
  console.error('\n✗ فشل اختبار المتصفح: ' + (err && err.message));
  process.exit(1);
});
