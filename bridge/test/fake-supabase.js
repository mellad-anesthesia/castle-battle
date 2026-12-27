'use strict';

/* خادم Supabase وهمي للاختبار فقط.
   يقلّد الجزء الذي نستخدمه من PostgREST: إدخال أحداث، upsert للحالة، قراءة، وحذف.
   الأعمدة تُقرأ من supabase/schema.sql نفسه، فأي عمود يكتبه الكود وغير موجود في SQL يفشل الاختبار. */

const http = require('http');
const fs = require('fs');
const path = require('path');

function parseColumns(sql, table) {
  const re = new RegExp('create table if not exists public\\.' + table + '\\s*\\(([\\s\\S]*?)\\n\\);', 'i');
  const m = sql.match(re);
  if (!m) throw new Error('لم أجد تعريف الجدول ' + table + ' في schema.sql');
  const cols = [];
  for (const line of m[1].split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('--')) continue;
    const col = t.match(/^([a-z_][a-z0-9_]*)\s+/i);
    if (col) cols.push(col[1]);
  }
  return cols;
}

function loadSchema() {
  const file = path.join(__dirname, '..', '..', 'supabase', 'schema.sql');
  const sql = fs.readFileSync(file, 'utf8');
  return {
    live_events: parseColumns(sql, 'live_events'),
    live_status: parseColumns(sql, 'live_status')
  };
}

function createFakeSupabase({ port = 0, requireKey = null } = {}) {
  const schema = loadSchema();
  const events = [];
  const status = new Map();
  const requests = [];
  let nextId = 1;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Content-Type': 'application/json; charset=utf-8'
    };
    const send = (code, obj) => { res.writeHead(code, cors); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
    if (req.method === 'OPTIONS') return send(204);

    const key = req.headers.apikey || '';
    requests.push({ method: req.method, path: url.pathname, query: url.search, key });

    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (requireKey && key !== requireKey) return send(401, { message: 'invalid api key' });
      let body = null;
      if (raw) { try { body = JSON.parse(raw); } catch (e) { return send(400, { message: 'bad json' }); } }

      /* --- إدخال أحداث --- */
      if (url.pathname === '/rest/v1/live_events' && req.method === 'POST') {
        const rows = Array.isArray(body) ? body : [body];
        for (const r of rows) {
          const extra = Object.keys(r).filter((k) => !schema.live_events.includes(k) && k !== 'created_at');
          if (extra.length) return send(400, { message: 'column "' + extra[0] + '" of relation "live_events" does not exist' });
          const missingRoom = r.room == null;
          if (missingRoom) return send(400, { message: 'null value in column "room"' });
          events.push({ id: nextId++, created_at: new Date().toISOString(), ...r });
        }
        return send(201, null);
      }

      /* --- حالة الجسر (upsert على room) --- */
      if (url.pathname === '/rest/v1/live_status' && req.method === 'POST') {
        const r = Array.isArray(body) ? body[0] : body;
        const extra = Object.keys(r).filter((k) => !schema.live_status.includes(k));
        if (extra.length) return send(400, { message: 'column "' + extra[0] + '" of relation "live_status" does not exist' });
        status.set(r.room, { ...(status.get(r.room) || {}), ...r });
        return send(201, null);
      }

      /* --- قراءة (فحص الإقلاع) --- */
      if (url.pathname === '/rest/v1/live_events' && req.method === 'GET') {
        const limit = Number(url.searchParams.get('limit') || 100);
        return send(200, events.slice(0, limit).map((e) => ({ id: e.id })));
      }
      if (url.pathname === '/rest/v1/live_status' && req.method === 'GET') {
        const room = (url.searchParams.get('room') || '').replace(/^eq\./, '');
        return send(200, status.has(room) ? [status.get(room)] : []);
      }

      /* --- حذف القديم --- */
      if (url.pathname === '/rest/v1/live_events' && req.method === 'DELETE') {
        const lt = url.searchParams.get('created_at') || '';
        const cutoff = lt.replace(/^lt\./, '');
        if (cutoff) {
          for (let i = events.length - 1; i >= 0; i--) {
            if (events[i].created_at < cutoff) events.splice(i, 1);
          }
        }
        return send(204);
      }

      /* --- نقطة للاختبار في المتصفح (بديل Realtime) --- */
      if (url.pathname === '/rows') {
        const since = Number(url.searchParams.get('since') || 0);
        const room = url.searchParams.get('room');
        return send(200, {
          events: events.filter((e) => e.id > since && (!room || e.room === room)),
          status: room ? status.get(room) || null : null,
          lastId: events.length ? events[events.length - 1].id : 0
        });
      }

      if (url.pathname === '/_debug') return send(200, { events, status: Array.from(status.values()), requests });
      return send(404, { message: 'not found' });
    });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({
        url: 'http://127.0.0.1:' + actual,
        events,
        status,
        requests,
        schema,
        port: actual,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

module.exports = { createFakeSupabase, loadSchema };

if (require.main === module) {
  createFakeSupabase({ port: Number(process.argv[2] || 54321) }).then((s) => {
    console.log('fake supabase on ' + s.url);
  });
}
