'use strict';

/* اختبار الجسر بدون بث حقيقي:
   1) منطق التحويل مباشرة (تعليقات، هدايا، كومبو، تجاهل اللايكات)
   2) الخادم كامل: نشغّله بـ MOCK=1 ونحقن أحداثاً عبر /simulate ثم نتأكد أنها وصلت
   التشغيل:  npm test   */

const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { createFakeSupabase } = require('./fake-supabase');
const { SupabaseSink } = require('../sink');
const { createBridge } = require('../bridge');
const { parseJoinTeam } = require('../mapping');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ✓ ' + name);
}

function user(id, nickname) {
  return { id: String(id), nickname, uniqueId: 'u' + id };
}

async function testLogic() {
  console.log('\n١) منطق التحويل');
  const fake = await createFakeSupabase();
  const sink = new SupabaseSink({ url: fake.url, key: 'test-key', room: 'tarikh_bibasat1', flushMs: 10 });
  const bridge = createBridge({ sink, defaultTeam: 1, streakMode: 'single', streakWindowMs: 60 });

  check('«1» و«١» و«٢» تنضم للفرق الصحيحة', () => {
    assert.strictEqual(parseJoinTeam('1'), 1);
    assert.strictEqual(parseJoinTeam('١'), 1);
    assert.strictEqual(parseJoinTeam('٢'), 2);
    assert.strictEqual(parseJoinTeam('2'), 2);
    assert.strictEqual(parseJoinTeam('فريق 2'), 2);
    assert.strictEqual(parseJoinTeam('مرحبا'), 0);
    assert.strictEqual(parseJoinTeam('11'), 0);
  });

  bridge.onChat({ content: '1', user: user(1, 'أبو حسين') });
  bridge.onChat({ content: '٢', user: user(2, 'زينب') });
  bridge.onChat({ content: 'هلا بالجميع', user: user(3, 'علي') }); // ليس أمر انضمام

  check('التعليقات غير الرقمية لا تُسجَّل', () => {
    assert.strictEqual(bridge.stats.joins, 2);
    assert.strictEqual(bridge.stats.ignored, 1);
  });

  /* كومبو وردة: ٣ تكرارات تنتهي بـ repeatEnd → صف واحد */
  const rose = (n, end) => ({
    giftId: '5655', gift: { name: 'Rose', diamondCount: 1 },
    repeatCount: n, repeatEnd: end, groupId: 'grp-rose-1', user: user(1, 'أبو حسين')
  });
  bridge.onGift(rose(1, false));
  bridge.onGift(rose(2, false));
  bridge.onGift(rose(3, true));

  /* هدية غالية من مشاهد لم ينضم → الفريق الافتراضي */
  bridge.onGift({
    giftId: '9999', gift: { name: 'Galaxy', diamondCount: 777 },
    repeatCount: 1, repeatEnd: true, groupId: 'grp-2', user: user(3, 'علي')
  });

  bridge.onIgnored('like');
  bridge.onIgnored('follow');

  await sleep(300);
  await sink.flush();
  await sleep(100);

  const rows = fake.events;
  check('عدد الصفوف: انضمامان + هديتان', () => {
    assert.strictEqual(rows.filter((r) => r.kind === 'join').length, 2);
    assert.strictEqual(rows.filter((r) => r.kind === 'gift').length, 2);
  });

  const combo = rows.find((r) => r.streak_id === 'grp-rose-1');
  check('الكومبو يُحسب مرة واحدة (repeat_count=1) والقيمة الإجمالية ٣', () => {
    assert.ok(combo, 'ما وصل صف الكومبو');
    assert.strictEqual(combo.repeat_count, 1);
    assert.strictEqual(combo.streak_total, 3);
    assert.strictEqual(combo.coins, 3);
    assert.strictEqual(combo.team, 1);
    assert.strictEqual(combo.gift_id, 'rose');
  });

  const big = rows.find((r) => r.streak_id === 'grp-2');
  check('هدية غير معروفة: السعر صحيح والفريق الافتراضي', () => {
    assert.ok(big);
    assert.strictEqual(big.coins, 777);
    assert.strictEqual(big.team, 1);
    assert.strictEqual(big.gift_id, 'g500');
    assert.strictEqual(big.gift_name, 'Galaxy');
  });

  check('اللايكات والمتابعات لا تنتج صفوفاً', () => {
    assert.strictEqual(rows.length, 4);
  });

  check('كل الأعمدة المكتوبة موجودة في schema.sql', () => {
    for (const r of rows) {
      for (const k of Object.keys(r)) {
        assert.ok(fake.schema.live_events.includes(k) || k === 'id' || k === 'created_at', 'عمود غريب: ' + k);
      }
    }
  });

  /* وضع scaled: الكومبو يتكرر بعدد مراته */
  const fake2 = await createFakeSupabase();
  const sink2 = new SupabaseSink({ url: fake2.url, key: 'k', room: 'r', flushMs: 10 });
  const b2 = createBridge({ sink: sink2, streakMode: 'scaled', streakWindowMs: 40 });
  b2.onChat({ content: '2', user: user(9, 'حيدر') });
  b2.onGift({ giftId: '1', gift: { name: 'Rose', diamondCount: 1 }, repeatCount: 5, repeatEnd: true, groupId: 'g-s', user: user(9, 'حيدر') });
  await sleep(200);
  await sink2.flush();
  await sleep(80);

  check('وضع scaled: ٥ تكرارات = ٥ تأثيرات (القيمة = السعر × التكرار)', () => {
    const r = fake2.events.find((e) => e.kind === 'gift');
    assert.ok(r);
    assert.strictEqual(r.repeat_count, 5);
    assert.strictEqual(r.coins, 1);                  // سعر الهدية الواحدة
    assert.strictEqual(r.coins * r.repeat_count, 5); // القيمة التي تصل للعبة
    assert.strictEqual(r.team, 2);
  });

  /* الكومبو الذي لا يصل repeatEnd يُغلق بمؤقت النافذة */
  const fake3 = await createFakeSupabase();
  const sink3 = new SupabaseSink({ url: fake3.url, key: 'k', room: 'r', flushMs: 10 });
  const b3 = createBridge({ sink: sink3, streakWindowMs: 50 });
  b3.onGift({ giftId: '1', gift: { name: 'Rose', diamondCount: 1 }, repeatCount: 4, repeatEnd: false, groupId: 'g-open', user: user(5, 'نور') });
  await sleep(400);
  await sink3.flush();
  await sleep(80);
  check('كومبو بلا repeatEnd يُغلق تلقائياً بعد نافذة الانتظار', () => {
    const r = fake3.events.find((e) => e.kind === 'gift');
    assert.ok(r, 'ما وصل صف');
    assert.strictEqual(r.streak_total, 4);
    assert.strictEqual(r.repeat_count, 1);
  });

  await fake.close(); await fake2.close(); await fake3.close();
}

async function testServer() {
  console.log('\n٢) الخادم كامل (MOCK=1 + /simulate)');
  const fake = await createFakeSupabase();
  const port = 18080;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      MOCK: '1',
      PORT: String(port),
      TIKTOK_USERNAME: 'tarikh_bibasat1',
      SUPABASE_URL: fake.url,
      SUPABASE_KEY: 'test-key',
      SIMULATE_TOKEN: 'sim-secret',
      HEARTBEAT_MS: '5000',
      PRUNE_MINUTES: '180'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });

  const base = 'http://127.0.0.1:' + port;
  let health = null;
  for (let i = 0; i < 40; i++) {
    await sleep(150);
    try {
      const r = await fetch(base + '/');
      if (r.ok) { health = await r.json(); break; }
    } catch (e) { /* لسا ما اشتغل */ }
  }

  try {
    check('الخادم يقلع ويعطي /healthz', () => {
      assert.ok(health, 'الخادم ما استجاب. السجل:\n' + out);
      assert.strictEqual(health.room, 'tarikh_bibasat1');
      assert.ok(['offline', 'connecting', 'connected'].includes(health.status));
    });

    const post = (body, token = 'sim-secret') => fetch(base + '/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sim-token': token },
      body: JSON.stringify(body)
    });

    const bad = await post({ type: 'chat', text: '1', user: 'x' }, 'wrong');
    check('/simulate يرفض المفتاح الغلط', () => assert.strictEqual(bad.status, 403));

    await post({ type: 'chat', text: '1', user: 'أبو حسين', userId: '100' });
    await post({ type: 'chat', text: '2', user: 'كرار', userId: '200' });
    await post({ type: 'gift', user: 'أبو حسين', userId: '100', gift: 'Rose', coins: 1, repeatCount: 2, repeatEnd: false, groupId: 'sim-grp' });
    await post({ type: 'gift', user: 'أبو حسين', userId: '100', gift: 'Rose', coins: 1, repeatCount: 4, repeatEnd: true, groupId: 'sim-grp' });
    await sleep(600);

    check('أحداث /simulate تصل إلى Supabase', () => {
      const joins = fake.events.filter((e) => e.kind === 'join');
      const gifts = fake.events.filter((e) => e.kind === 'gift');
      assert.strictEqual(joins.length, 2, 'انضمامان');
      assert.strictEqual(gifts.length, 1, 'هدية واحدة (كومبو مجمّع)');
      assert.strictEqual(gifts[0].repeat_count, 1);
      assert.strictEqual(gifts[0].streak_total, 4);
      assert.strictEqual(gifts[0].coins, 4);
      assert.strictEqual(gifts[0].team, 1);
    });

    check('حالة الجسر مكتوبة في live_status', () => {
      const st = fake.status.get('tarikh_bibasat1');
      assert.ok(st, 'ما فيه صف حالة');
      assert.ok(['offline', 'connecting', 'connected'].includes(st.state));
      assert.ok(st.updated_at);
    });

    const after = await (await fetch(base + '/')).json();
    check('/ تعرض عدّادات الأحداث', () => {
      assert.strictEqual(after.events.joins, 2);
      assert.strictEqual(after.events.gifts, 1);
    });
  } finally {
    child.kill('SIGTERM');
    await sleep(300);
    await fake.close();
  }
}

(async () => {
  await testLogic();
  await testServer();
  console.log('\nكل الاختبارات نجحت (' + passed + ')');
})().catch((err) => {
  console.error('\n✗ فشل الاختبار:', err && err.message);
  process.exit(1);
});
