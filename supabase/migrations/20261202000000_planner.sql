-- 스터디 플래너: 기기 간 동기화 + 이메일 알림
-- 다른 앱과 같은 Supabase 프로젝트를 함께 쓰므로 모든 객체에 planner_ 접두사를 붙인다.

-- 1) 동기화 항목. 앱의 각 엔티티(과목·할 일·일정·세션·알림·회고·설정)를 JSON 한 행으로 저장한다.
--    updated_at: 클라이언트가 수정한 시각 (마지막 수정 우선 비교용)
--    server_at : 서버가 받은 시각 (증분 pull 커서)
create table public.planner_items (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('subject', 'task', 'event', 'session', 'reminder', 'reflection', 'settings')),
  id         text not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null,
  server_at  timestamptz not null default now(),
  primary key (user_id, kind, id)
);
create index planner_items_user_server_at on public.planner_items (user_id, server_at);

alter table public.planner_items enable row level security;
create policy "planner_items: owner only" on public.planner_items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.planner_items_touch_server_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_at := clock_timestamp();
  return new;
end $$;
create trigger planner_items_touch before insert or update on public.planner_items
  for each row execute function public.planner_items_touch_server_at();

-- 마지막 수정 우선(LWW) 업서트: 서버 쪽이 더 최신이면 덮어쓰지 않는다
create function public.planner_push_items(rows jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.planner_items as i (user_id, kind, id, data, deleted, updated_at)
  select auth.uid(), r ->> 'kind', r ->> 'id', r -> 'data',
         coalesce((r ->> 'deleted')::boolean, false), (r ->> 'updated_at')::timestamptz
  from jsonb_array_elements(rows) as r
  on conflict (user_id, kind, id) do update
    set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at
    where i.updated_at <= excluded.updated_at;
$$;
grant execute on function public.planner_push_items(jsonb) to authenticated;

-- 2) 사용자 설정 (시간대, 이메일 알림 on/off). 이메일 주소는 auth.users 것만 쓴다.
create table public.planner_profiles (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  timezone      text not null default 'Asia/Seoul',
  email_enabled boolean not null default true,
  updated_at    timestamptz not null default now()
);
alter table public.planner_profiles enable row level security;
create policy "planner_profiles: owner only" on public.planner_profiles
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3) 이메일 발송 기록 (중복 발송 방지). 서비스 역할(Edge Function)만 접근.
create table public.planner_email_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.planner_email_log enable row level security;

-- 4) 5분마다 planner-reminders 함수 호출.
--    planner_project_url, planner_cron_secret 은 Vault에 한 번 넣어 둔다 (README "이메일 알림 설정" 참고).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'planner-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'planner_project_url') || '/functions/v1/planner-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'planner_cron_secret'), '')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
