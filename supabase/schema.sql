-- =====================================================================
--  FIST FIGHT CLUB — база данных игроков (Supabase)
--  Вставь целиком в Supabase → SQL Editor → New query → Run.
--  Скрипт можно запускать повторно: он ничего не ломает и не удаляет данные.
-- =====================================================================

-- ---------- 1. Профиль игрока ----------
-- id = id пользователя из Supabase Auth (почта или «Быстрый старт»).
-- Названия лиг, ID скинов и валюты — ровно как в коде игры:
--   лиги  LEAGUES:   БРОНЗА, СЕРЕБРО, ЗОЛОТО, ПЛАТИНА, АЛМАЗ, ЧЕМПИОН
--   coins = Fist Coin (PROG.g), gems = Fist Gem (PROG.d), xp = опыт (PROG.xp)
--   trophies = фисты (PROG.tr), best_trophies = рекорд (PROG.best)
--   outfit = надетый образ (PROG.outfit): 'custom' (свой) или ID скина
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nickname      text        not null default 'Боксёр' check (char_length(nickname) between 1 and 16),
  trophies      integer     not null default 0 check (trophies >= 0),
  best_trophies integer     not null default 0 check (best_trophies >= 0),
  league        text        not null default 'БРОНЗА'
                check (league in ('БРОНЗА','СЕРЕБРО','ЗОЛОТО','ПЛАТИНА','АЛМАЗ','ЧЕМПИОН')),
  coins         integer     not null default 0 check (coins >= 0),
  gems          integer     not null default 0 check (gems >= 0),
  xp            integer     not null default 0 check (xp >= 0),
  outfit        text        not null default 'custom'
                check (outfit in ('custom','nerd','glutton','santa','cop','rapper','boss','skeleton','rebel')),
  save          jsonb       not null default '{}'::jsonb,   -- полный снимок сохранения: квесты, бэги, баффы, трофейная дорога, внешний вид
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------- 2. Инвентарь ----------
-- item_type: skin    — скины за Fist Gem (PROG.skins)
--            item    — предметы магазина: перчатки, обувь, аксессуары (PROG.items, например g_skull, s_sneak, a_cat)
--            buff    — открытые баффы (PROG.buffs, например fastStart, regen)
--            special — открытые спецудары (PROG.specs, например backfist, dblBack)
create table if not exists public.inventory (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  item_type   text        not null check (item_type in ('skin','item','buff','special')),
  item_id     text        not null check (char_length(item_id) between 1 and 40),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id),
  constraint inventory_skin_ids check (
    item_type <> 'skin' or item_id in ('nerd','glutton','santa','cop','rapper','boss','skeleton','rebel'))
);

create index if not exists profiles_trophies_idx on public.profiles (trophies desc);

-- ---------- 3. updated_at обновляется сам ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------- 4. Безопасность (RLS): каждый видит и меняет только своё ----------
alter table public.profiles  enable row level security;
alter table public.inventory enable row level security;

drop policy if exists "profiles: read own"   on public.profiles;
drop policy if exists "profiles: insert own" on public.profiles;
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: read own"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: insert own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "inventory: read own"   on public.inventory;
drop policy if exists "inventory: insert own" on public.inventory;
create policy "inventory: read own"   on public.inventory for select to authenticated using ((select auth.uid()) = user_id);
create policy "inventory: insert own" on public.inventory for insert to authenticated with check ((select auth.uid()) = user_id);
-- Удалять и менять купленное нельзя: покупки только добавляются.

-- ---------- 5. Доступ через API: только вошедшим игрокам (в том числе гостям «Быстрого старта») ----------
revoke all on public.profiles  from anon;
revoke all on public.inventory from anon;
grant select, insert, update on public.profiles  to authenticated;
grant select, insert         on public.inventory to authenticated;
