'use strict';

/* منطق التحويل: من رسائل تيك توك إلى صفوف الأحداث التي تقرأها اللعبة.
   هذا الملف لا يعرف شيئاً عن الشبكة ولا عن تيك توك — يستقبل رسائل فقط،
   ولهذا يمكن اختباره بأحداث وهمية (test/simulate.js). */

const { parseJoinTeam, giftIdForCoins, StreakTracker } = require('./mapping');

function userName(user) {
  if (!user) return 'مشاهد';
  return String(user.nickname || user.uniqueId || user.displayId || 'مشاهد').slice(0, 60);
}

function userId(user) {
  if (!user) return '';
  return String(user.id || user.userId || user.uniqueId || '');
}

function createBridge({
  sink,
  defaultTeam = 1,
  streakMode = 'single',
  streakWindowMs = 2500,
  joinDedupeMs = 30000,
  log = () => {},
  now = () => Date.now()
} = {}) {
  const teamOf = new Map();        // userId → 1 | 2 (آخر فريق انضم له)
  const lastJoin = new Map();      // userId:team → وقت
  const stats = { joins: 0, gifts: 0, ignored: 0, lastEventAt: null, lastError: null };

  const streaks = new StreakTracker({
    windowMs: streakWindowMs,
    mode: streakMode,
    now,
    onFire: (g) => {
      const row = {
        kind: 'gift',
        team: g.team,
        user_id: g.user_id,
        user_name: g.user_name,
        gift_id: g.gift_id,
        gift_name: g.gift_name,
        coins: Math.max(0, Math.round(g.coins)),
        repeat_count: g.repeat_count,
        streak_total: g.repeats,
        streak_id: g.streak_id
      };
      stats.gifts++;
      stats.lastEventAt = new Date().toISOString();
      log('🎁 ' + row.user_name + ' → فريق ' + row.team + ' · ' + row.gift_name +
          ' · ' + row.coins + ' 🪙 · ×' + row.streak_total + (row.repeat_count === 1 && row.streak_total > 1 ? ' (كومبو مرة واحدة)' : ''));
      if (sink) sink.insertEvent(row);
      return row;
    }
  });

  /* تعليق: «1» أو «٢» ينضم لفريق */
  function onChat(msg) {
    const text = msg && (msg.content != null ? msg.content : msg.comment);
    const team = parseJoinTeam(text);
    if (!team) { stats.ignored++; return null; }

    const uid = userId(msg.user);
    const name = userName(msg.user);
    const key = uid + ':' + team;
    const t = now();
    const last = lastJoin.get(key) || 0;
    if (t - last < joinDedupeMs) { stats.ignored++; return null; } // نفس المشاهد كتب «1» مرتين بسرعة
    lastJoin.set(key, t);
    if (uid) teamOf.set(uid, team);

    const row = { kind: 'join', team, user_id: uid, user_name: name, gift_id: null, gift_name: null, coins: 0, repeat_count: 1, streak_total: 1, streak_id: null };
    stats.joins++;
    stats.lastEventAt = new Date().toISOString();
    log('👤 ' + name + ' انضم إلى فريق ' + team);
    if (sink) sink.insertEvent(row);
    return row;
  }

  /* هدية: تُجمع ككومبو واحد ثم تُرسل مرة واحدة */
  function onGift(msg) {
    if (!msg) return null;
    const gift = msg.gift || {};
    const info = msg.extendedGiftInfo || {};
    const coins = Number(
      gift.diamondCount != null ? gift.diamondCount
        : info.diamond_count != null ? info.diamond_count
          : msg.diamondCount || 0
    ) || 0;
    const name = String(gift.name || info.name || msg.giftName || ('هدية ' + (msg.giftId || ''))).slice(0, 60);
    const uid = userId(msg.user);
    const team = teamOf.get(uid) || defaultTeam;
    const streakKey = msg.groupId ? String(msg.groupId) : (uid || 'anon') + ':' + (msg.giftId || name);

    streaks.push({
      key: streakKey,
      repeatCount: msg.repeatCount || 1,
      repeatEnd: !!msg.repeatEnd || Number(msg.repeatEnd) === 1,
      payload: {
        team,
        user_id: uid,
        user_name: userName(msg.user),
        gift_id: giftIdForCoins(coins),
        gift_name: name,
        coins,
        streak_id: streakKey
      }
    });
    return null;
  }

  /* لايكات ومتابعات ومشاركات: لا شيء (مطلوب تجاهلها الآن) */
  function onIgnored(kind) {
    stats.ignored++;
    if (kind === 'like' && stats.ignored % 200 === 0) log('… لايكات/متابعات تم تجاهلها: ' + stats.ignored);
    return null;
  }

  function setTeam(uid, team) { if (uid) teamOf.set(uid, team === 2 ? 2 : 1); }
  function teamFor(uid) { return teamOf.get(uid) || defaultTeam; }

  return { onChat, onGift, onIgnored, setTeam, teamFor, stats, streaks, flushStreaks: () => streaks.flushAll() };
}

module.exports = { createBridge };
