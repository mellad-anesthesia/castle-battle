-- ============================================================================
-- معركة القلعة — جداول البث المباشر
-- شغّل هذا الملف مرة واحدة في Supabase:  Dashboard → SQL Editor → New query → الصق → Run
-- ============================================================================

-- 1) الأحداث: كل تعليق «1/2» وكل هدية = صف واحد
create table if not exists public.live_events (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  room         text not null,                    -- اسم حساب تيك توك (بلا @)
  kind         text not null check (kind in ('join', 'gift')),
  team         smallint check (team in (1, 2)),
  user_id      text,                             -- معرّف المشاهد عند تيك توك
  user_name    text,                             -- الاسم الظاهر
  gift_id      text,                             -- معرّف تقريبي من جدول هدايا اللوحة
  gift_name    text,                             -- اسم الهدية عند تيك توك
  coins        integer not null default 0,       -- قيمة الكومبو كاملة (سعر الهدية × مرات التكرار)
  repeat_count integer not null default 1,       -- كم مرة يتنفّذ التأثير في اللعبة (1 = الكومبو مرة واحدة)
  streak_total integer not null default 1,       -- مرات الكومبو الفعلية (للعرض فقط)
  streak_id    text                              -- معرّف الكومبو، لمنع العدّ المزدوج
);

create index if not exists live_events_room_id_idx on public.live_events (room, id desc);
create index if not exists live_events_created_idx on public.live_events (created_at);

-- 2) حالة الجسر: صف واحد لكل غرفة
create table if not exists public.live_status (
  room       text primary key,
  state      text not null,                      -- connected | connecting | offline | error | stopped
  message    text,
  viewers    integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 3) الحماية: المفتاح العام (publishable/anon) يقرأ فقط، والكتابة للجسر بمفتاحه السري
alter table public.live_events enable row level security;
alter table public.live_status enable row level security;

drop policy if exists "live_events readable" on public.live_events;
create policy "live_events readable" on public.live_events
  for select to anon, authenticated using (true);

drop policy if exists "live_status readable" on public.live_status;
create policy "live_status readable" on public.live_status
  for select to anon, authenticated using (true);

revoke insert, update, delete on public.live_events from anon, authenticated;
revoke insert, update, delete on public.live_status from anon, authenticated;
grant select on public.live_events to anon, authenticated;
grant select on public.live_status to anon, authenticated;
grant all on public.live_events to service_role;
grant all on public.live_status to service_role;

-- 4) البث اللحظي (Realtime): بدون هذا لا تصل الأحداث للصفحة
do $$
begin
  begin
    alter publication supabase_realtime add table public.live_events;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.live_status;
  exception when duplicate_object then null;
  end;
end $$;

-- 5) تنظيف تلقائي للأحداث الأقدم من ٣ ساعات (الجسر ينظّف أيضاً، هذا احتياط)
create or replace function public.live_events_cleanup() returns void
language sql security definer as $$
  delete from public.live_events where created_at < now() - interval '3 hours';
$$;

-- للتشغيل اليدوي عند الحاجة:
-- select public.live_events_cleanup();

-- ============================================================================
-- بعد التشغيل: انسخ من Project Settings → API
--   Project URL          → SUPABASE_URL في الجسر
--   Secret key (service_role) → SUPABASE_KEY في الجسر  ← سري، لا يوضع في الصفحة
--   Publishable key      → يُستخدم في الصفحة (لوحة/لعبة) للقراءة فقط
-- ============================================================================
