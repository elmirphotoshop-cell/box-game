-- =====================================================================
--  FIST FIGHT CLUB — история PvP-боёв
--  Запусти ПОСЛЕ schema.sql: Supabase → SQL Editor → New query → Run.
--  Можно запускать повторно.
--
--  Фисты из боёв с ботами игра сохраняет сама, а результаты PvP-боёв
--  записывает сервер Colyseus ключом service_role. Поэтому менять фисты
--  игре разрешено — иначе прогресс из обычных боёв пропадал бы при входе.
-- =====================================================================

-- Если раньше запускалась версия этого файла, которая запрещала игре менять фисты, — возвращаем права
grant update on public.profiles to authenticated;

-- История боёв (пишет только сервер; игрок читает свои бои)
create table if not exists public.matches (
  id          bigint generated always as identity primary key,
  room_id     text        not null,
  winner      uuid        references auth.users (id) on delete set null,
  loser       uuid        references auth.users (id) on delete set null,
  how         text        not null check (how in ('ko','tko','pts','acc','draw','dc')),
  created_at  timestamptz not null default now()
);
alter table public.matches enable row level security;
drop policy if exists "matches: read own" on public.matches;
create policy "matches: read own" on public.matches for select to authenticated
  using ((select auth.uid()) in (winner, loser));
revoke all on public.matches from anon;
grant select on public.matches to authenticated;

-- обновить список функций и таблиц у API Supabase сразу, без ожидания
notify pgrst, 'reload schema';
