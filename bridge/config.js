'use strict';

/* إعدادات الجسر — كل شيء من متغيرات البيئة، ولا باسورد ولا كوكيز في أي مكان. */

function normalizeUsername(raw) {
  if (!raw) return '';
  let v = String(raw).trim();
  const fromUrl = v.match(/tiktok\.com\/@?([A-Za-z0-9._]+)/i);
  if (fromUrl) v = fromUrl[1];
  return v.replace(/^@+/, '').trim().toLowerCase();
}

function intEnv(env, name, def) {
  const n = parseInt(env[name], 10);
  return Number.isFinite(n) ? n : def;
}

function loadConfig(env = process.env) {
  const username = normalizeUsername(env.TIKTOK_USERNAME);
  const supabaseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = String(env.SUPABASE_KEY || '');
  const room = normalizeUsername(env.ROOM) || username;
  return {
    username,
    room,
    supabaseUrl,
    supabaseKey,
    port: intEnv(env, 'PORT', 8080),
    defaultTeam: env.DEFAULT_TEAM === '2' ? 2 : 1,
    streakMode: env.STREAK_MODE === 'scaled' ? 'scaled' : 'single',
    streakWindowMs: intEnv(env, 'STREAK_WINDOW_MS', 2500),
    offlineRetryMs: intEnv(env, 'OFFLINE_RETRY_MS', 30000),
    heartbeatMs: intEnv(env, 'HEARTBEAT_MS', 30000),
    pruneMinutes: intEnv(env, 'PRUNE_MINUTES', 180),
    simulateToken: String(env.SIMULATE_TOKEN || ''),
    mock: String(env.MOCK || '') === '1',
    apiKey: String(env.EULER_API_KEY || '')
  };
}

function validate(cfg) {
  const problems = [];
  if (!cfg.username && !cfg.mock) problems.push('TIKTOK_USERNAME مفقود');
  if (!cfg.supabaseUrl) problems.push('SUPABASE_URL مفقود');
  if (!cfg.supabaseKey) problems.push('SUPABASE_KEY مفقود');
  return problems;
}

module.exports = { loadConfig, normalizeUsername, validate };
