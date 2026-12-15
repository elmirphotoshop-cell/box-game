-- =====================================================================
--  FIST FIGHT CLUB — защита фистов для PvP-сервера
--  Запусти ПОСЛЕ schema.sql: Supabase → SQL Editor → New query → Run.
--
--  Что меняется: игрок через приложение больше не может сам менять фисты,
--  рекорд и лигу — их меняет только сервер Colyseus ключом service_role.
--  Ник, скин, валюта и полный снимок сохранения игра обновляет как раньше.
-- =====================================================================

revoke update on public.profiles from authenticated;
grant update (nickname, coins, gems, xp, outfit, save) on public.profiles to authenticated;

-- Первый вход (перенос старого прогресса) по-прежнему создаёт профиль с фистами с устройства.
-- После этого фисты меняются только результатами боёв на сервере.

-- Таблица результатов боёв (история; пишет только сервер, игрок читает свои)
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
