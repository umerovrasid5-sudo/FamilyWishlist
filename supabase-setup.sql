-- ============================================================
-- Скрипт настройки базы данных в Supabase для Семейного Вишлиста
-- Как запустить:
-- 1. Зайди на https://supabase.com и создай бесплатный проект
-- 2. В левом меню открой "SQL Editor" -> "New query"
-- 3. Скопируй ВЕСЬ этот файл, вставь туда и нажми "Run"
-- ============================================================

-- Таблица членов семьи
create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  avatar text not null default '🎄',
  pin_hash text not null default '',
  created_at timestamptz not null default now()
);

-- На случай если таблица уже была создана раньше — безопасно добавляем колонку пароля
alter table public.family_members add column if not exists pin_hash text not null default '';

-- Таблица подарков (вишлистов)
create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.family_members(id) on delete cascade,
  title text not null,
  url text default '',
  price integer,
  note text default '',
  priority text not null default 'normal', -- 'high' | 'normal' | 'idea'
  image_data text default '',
  booked_by_id uuid references public.family_members(id) on delete set null,
  booked_by_name text default '',
  created_at timestamptz not null default now()
);

-- Индекс для быстрой загрузки подарков по человеку
create index if not exists wishes_member_id_idx on public.wishes(member_id);

-- Выдаём права ролям API на работу с таблицами
grant usage on schema public to anon, authenticated;
grant all on table public.family_members to anon, authenticated;
grant all on table public.wishes to anon, authenticated;

-- Включаем Row Level Security и разрешаем доступ с ключом приложения
alter table public.family_members enable row level security;
alter table public.wishes enable row level security;

drop policy if exists "Allow all family_members" on public.family_members;
create policy "Allow all family_members"
  on public.family_members
  for all
  using (true)
  with check (true);

drop policy if exists "Allow all wishes" on public.wishes;
create policy "Allow all wishes"
  on public.wishes
  for all
  using (true)
  with check (true);

-- Включаем Realtime, чтобы изменения появлялись у всех мгновенно
do $$
begin
  alter publication supabase_realtime add table public.family_members;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.wishes;
exception when duplicate_object then null;
end $$;

-- Сразу добавляем участников семьи (если таблица ещё пустая)
insert into public.family_members (name, avatar)
select name, avatar from (
  values
    ('Рашид', '🎅'),
    ('Ася', '🦊'),
    ('Няня', '🤶'),
    ('Саша', '🐰')
) as v(name, avatar)
where not exists (select 1 from public.family_members);
