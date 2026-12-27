'use strict';

/* الكتابة إلى Supabase عبر REST (PostgREST).
   يستخدم مفتاح الخدمة (SUPABASE_KEY = secret / service_role) — لا يوضع في الصفحة أبداً.
   الجدولان: live_events (أحداث) و live_status (حالة الاتصال). */

class SupabaseSink {
  constructor({ url, key, room, log = () => {}, fetchImpl = globalThis.fetch, flushMs = 350, maxBatch = 40 }) {
    this.url = String(url || '').replace(/\/+$/, '');
    this.key = key || '';
    this.room = room;
    this.log = log;
    this.fetch = fetchImpl;
    this.flushMs = flushMs;
    this.maxBatch = maxBatch;
    this.queue = [];
    this.timer = null;
    this.inflight = false;
    this.failures = 0;
    this.lastError = null;
    this.written = 0;
  }

  get headers() {
    return {
      apikey: this.key,
      Authorization: 'Bearer ' + this.key,
      'Content-Type': 'application/json'
    };
  }

  async request(path, { method = 'POST', body, prefer } = {}) {
    const res = await this.fetch(this.url + path, {
      method,
      headers: { ...this.headers, ...(prefer ? { Prefer: prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.text()).slice(0, 300); } catch (e) { /* تجاهل */ }
      const err = new Error('Supabase ' + method + ' ' + path + ' → ' + res.status + ' ' + detail);
      err.status = res.status;
      throw err;
    }
    const text = await res.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  /* ---- أحداث اللعبة ---- */
  insertEvent(row) {
    this.queue.push({ ...row, room: this.room });
    if (this.queue.length >= this.maxBatch) this.flush();
    else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.flushMs);
      if (this.timer.unref) this.timer.unref();
    }
  }

  async flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.inflight || !this.queue.length) return;
    this.inflight = true;
    const batch = this.queue.splice(0, this.maxBatch);
    try {
      await this.request('/rest/v1/live_events', {
        method: 'POST',
        body: batch,
        prefer: 'return=minimal'
      });
      this.written += batch.length;
      this.failures = 0;
      this.lastError = null;
    } catch (err) {
      this.failures++;
      this.lastError = err.message;
      this.log('خطأ في الكتابة إلى Supabase: ' + err.message);
      // نرجّع الأحداث للطابور (بحد أعلى) حتى لا تضيع لو كان الانقطاع مؤقتاً
      this.queue = batch.concat(this.queue).slice(0, 400);
    } finally {
      this.inflight = false;
    }
    if (this.queue.length) {
      const wait = Math.min(30000, 1000 * Math.pow(2, Math.min(this.failures, 5)));
      this.timer = setTimeout(() => this.flush(), this.failures ? wait : this.flushMs);
      if (this.timer.unref) this.timer.unref();
    }
  }

  /* ---- حالة الاتصال (صف واحد لكل غرفة) ---- */
  async setStatus(state, { message = null, viewers = 0 } = {}) {
    const row = {
      room: this.room,
      state,
      message,
      viewers: Number(viewers) || 0,
      updated_at: new Date().toISOString()
    };
    try {
      await this.request('/rest/v1/live_status?on_conflict=room', {
        method: 'POST',
        body: row,
        prefer: 'resolution=merge-duplicates,return=minimal'
      });
      return true;
    } catch (err) {
      this.lastError = err.message;
      this.log('تعذّر تحديث الحالة: ' + err.message);
      return false;
    }
  }

  /* ---- تنظيف الأحداث القديمة حتى لا يكبر الجدول ---- */
  async prune(minutes = 180) {
    const cutoff = new Date(Date.now() - minutes * 60000).toISOString();
    try {
      await this.request('/rest/v1/live_events?created_at=lt.' + encodeURIComponent(cutoff), { method: 'DELETE' });
      return true;
    } catch (err) {
      this.log('تعذّر التنظيف: ' + err.message);
      return false;
    }
  }

  /* فحص سريع عند الإقلاع: هل الجداول موجودة والمفتاح صحيح؟ */
  async selfTest() {
    try {
      await this.request('/rest/v1/live_events?select=id&limit=1', { method: 'GET' });
      return { ok: true };
    } catch (err) {
      let hint = err.message;
      if (err.status === 404 || /42P01|does not exist/i.test(err.message)) {
        hint = 'الجدول live_events غير موجود — شغّل supabase/schema.sql أولاً.';
      } else if (err.status === 401 || err.status === 403) {
        hint = 'المفتاح مرفوض — تأكد أن SUPABASE_KEY هو المفتاح السري (secret / service_role) وليس publishable.';
      }
      return { ok: false, message: hint, status: err.status };
    }
  }
}

module.exports = { SupabaseSink };
