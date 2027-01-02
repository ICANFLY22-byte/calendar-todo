-- ============================================================
-- 待办清单 (Calendar Todo) - Supabase PostgreSQL Schema
-- 使用方法：打开 Supabase 控制台 -> SQL Editor -> 粘贴全部内容 -> Run
-- 可重复执行，不会因对象已存在而报错。
-- ============================================================

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  date date not null,
  completed boolean not null default false,
  color text not null default 'emerald' check (color in ('emerald', 'blue', 'amber', 'rose', 'violet')),
  priority text not null default 'none' check (priority in ('none', 'low', 'medium', 'high')),
  note text not null default '',
  repeat_type text not null default 'none' check (repeat_type in ('none', 'daily', 'weekdays', 'weekly', 'monthly')),
  repeat_end_date date null,
  completed_dates text[] not null default '{}',
  excluded_dates text[] not null default '{}',
  start_time text null check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time text null check (end_time is null or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  reminder_minutes integer null check (reminder_minutes is null or (start_time is not null and reminder_minutes >= 0 and reminder_minutes <= 1440)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint todos_time_range_order_chk check (end_time is null or (start_time is not null and end_time > start_time))
);

create index if not exists todos_user_date_idx
  on public.todos (user_id, date, created_at);

create index if not exists todos_user_recurring_idx
  on public.todos (user_id, date)
  where repeat_type <> 'none';

-- 自动维护 updated_at（使用 security invoker + 空 search_path，符合 Supabase 安全规范）
create or replace function public.handle_todos_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_todos_updated_at on public.todos;
create trigger set_todos_updated_at
  before update on public.todos
  for each row
  execute function public.handle_todos_updated_at();

-- 开启行级安全（RLS），严格隔离每个用户的数据
alter table public.todos enable row level security;

drop policy if exists "todos_select_own" on public.todos;
create policy "todos_select_own"
  on public.todos for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "todos_insert_own" on public.todos;
create policy "todos_insert_own"
  on public.todos for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_update_own" on public.todos;
create policy "todos_update_own"
  on public.todos for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "todos_delete_own" on public.todos;
create policy "todos_delete_own"
  on public.todos for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 开启 Realtime 实时同步（PC 与手机端互相即时更新）
alter table public.todos replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'todos'
  ) then
    alter publication supabase_realtime add table public.todos;
  end if;
end $$;

-- ============================================================
-- 赚钱目标（每日收入与欠缺累计）
-- ============================================================

create table if not exists public.income_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  title text not null default '每日赚钱目标' check (char_length(trim(title)) > 0),
  daily_target numeric(12, 2) not null check (daily_target > 0),
  start_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_income_goals_updated_at on public.income_goals;
create trigger set_income_goals_updated_at
  before update on public.income_goals
  for each row
  execute function public.handle_todos_updated_at();

alter table public.income_goals enable row level security;

drop policy if exists "income_goals_select_own" on public.income_goals;
create policy "income_goals_select_own"
  on public.income_goals for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "income_goals_insert_own" on public.income_goals;
create policy "income_goals_insert_own"
  on public.income_goals for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "income_goals_update_own" on public.income_goals;
create policy "income_goals_update_own"
  on public.income_goals for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "income_goals_delete_own" on public.income_goals;
create policy "income_goals_delete_own"
  on public.income_goals for delete
  to authenticated
  using ((select auth.uid()) = user_id);

alter table public.income_goals replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'income_goals'
  ) then
    alter publication supabase_realtime add table public.income_goals;
  end if;
end $$;

create table if not exists public.income_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists income_records_user_date_idx
  on public.income_records (user_id, date desc, created_at desc);

drop trigger if exists set_income_records_updated_at on public.income_records;
create trigger set_income_records_updated_at
  before update on public.income_records
  for each row
  execute function public.handle_todos_updated_at();

alter table public.income_records enable row level security;

drop policy if exists "income_records_select_own" on public.income_records;
create policy "income_records_select_own"
  on public.income_records for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "income_records_insert_own" on public.income_records;
create policy "income_records_insert_own"
  on public.income_records for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "income_records_update_own" on public.income_records;
create policy "income_records_update_own"
  on public.income_records for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "income_records_delete_own" on public.income_records;
create policy "income_records_delete_own"
  on public.income_records for delete
  to authenticated
  using ((select auth.uid()) = user_id);

alter table public.income_records replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'income_records'
  ) then
    alter publication supabase_realtime add table public.income_records;
  end if;
end $$;
