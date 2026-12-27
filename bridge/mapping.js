'use strict';

/* تحويل أحداث تيك توك إلى صيغة اللعبة:
   - تعليق «1» / «١» / «2» / «٢»  → انضمام لفريق
   - هدية → وحدة أو ضربة حسب جدول الهدايا (نفس جدول اللوحة، بمطابقة السعر)
   - كومبو (streak) → يُحسب مرة واحدة
   - لايكات ومتابعات → تُتجاهل
*/

const AR_DIGITS = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
};

function normalizeText(raw) {
  if (raw == null) return '';
  let s = String(raw);
  s = s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (c) => AR_DIGITS[c] || c);
  s = s.replace(/[\u064B-\u0652\u0670\u0640\u200f\u200e\uFE0F\u20E3]/g, ''); // تشكيل وتطويل وعلامات اتجاه
  s = s.replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  return s.trim().toLowerCase();
}

/* الفريق من نص التعليق: 0 = ليس أمر انضمام */
function parseJoinTeam(raw) {
  const s = normalizeText(raw).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!s) return 0;
  if (/^(1|one|واحد)$/.test(s)) return 1;
  if (/^(2|two|اثنين|اثنان)$/.test(s)) return 2;
  const m = s.match(/^(?:فريق|تيم|team)\s*([12])$/) || s.match(/^([12])\s*(?:فريق|تيم|team)$/);
  if (m) return Number(m[1]);
  return 0;
}

/* جدول الهدايا نفسه الموجود في اللوحة (game.js → DEFAULT_GIFTS).
   يُستخدم فقط لكتابة معرّف تقريبي في قاعدة البيانات؛ اللعبة تطابق بالسعر من جدولها الحيّ. */
const GIFT_TABLE = [
  { coins: 1, id: 'rose' }, { coins: 100, id: 'g100' }, { coins: 200, id: 'g200' },
  { coins: 300, id: 'heal' }, { coins: 400, id: 'speed' }, { coins: 500, id: 'g500' },
  { coins: 1000, id: 'g1000' }, { coins: 2000, id: 'g2000' }, { coins: 2500, id: 'g2500' },
  { coins: 3000, id: 'g3000' }, { coins: 3500, id: 'g3500' }, { coins: 4000, id: 'g4000' },
  { coins: 4500, id: 'g4500' }, { coins: 5000, id: 'titan' }, { coins: 6000, id: 'g6000' },
  { coins: 20000, id: 'g20000' }
];

/* أقرب سعر لا يتجاوز القيمة (نفس منطق الصفحة) */
function giftIdForCoins(coins) {
  const c = Number(coins) || 0;
  let best = null;
  for (const g of GIFT_TABLE) {
    if (g.coins <= c && (!best || g.coins > best.coins)) best = g;
  }
  return best ? best.id : GIFT_TABLE[0].id;
}

/* ---- كومبو الهدايا: كل مجموعة تُرسل مرة واحدة ---- */
class StreakTracker {
  constructor({ windowMs = 2500, mode = 'single', onFire, now = () => Date.now() } = {}) {
    this.windowMs = windowMs;
    this.mode = mode;         // single: الكومبو مرة واحدة | scaled: يتكرر بعدد مرات الكومبو
    this.onFire = onFire || (() => {});
    this.now = now;
    this.pending = new Map();
  }

  push({ key, repeatCount = 1, repeatEnd = false, payload }) {
    const repeats = Math.max(1, Number(repeatCount) || 1);
    let entry = this.pending.get(key);
    if (!entry) {
      entry = { payload, repeats: 0, timer: null, fired: false };
      this.pending.set(key, entry);
    }
    entry.payload = payload || entry.payload;
    entry.repeats = Math.max(entry.repeats, repeats);
    if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }

    if (repeatEnd) {
      this._fire(key, entry);
      return;
    }
    entry.timer = setTimeout(() => this._fire(key, entry), this.windowMs);
    if (entry.timer.unref) entry.timer.unref();
  }

  _fire(key, entry) {
    if (!entry || entry.fired) return;
    entry.fired = true;
    if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }
    this.pending.delete(key);
    const repeats = Math.max(1, entry.repeats);
    const effectCount = this.mode === 'scaled' ? repeats : 1;
    const perGift = Number(entry.payload.coins) || 0;
    this.onFire({
      ...entry.payload,
      repeats,
      repeat_count: effectCount,
      // في وضع single تبقى القيمة الإجمالية صحيحة، والتأثير مرة واحدة
      coins: this.mode === 'scaled' ? perGift : perGift * repeats
    });
  }

  flushAll() {
    for (const [key, entry] of Array.from(this.pending.entries())) this._fire(key, entry);
  }
}

module.exports = { normalizeText, parseJoinTeam, giftIdForCoins, StreakTracker, GIFT_TABLE };
