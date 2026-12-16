-- =====================================================================
--  FIST FIGHT CLUB — рейтинг (топ по фистам)
--  Supabase → SQL Editor → New query → вставь → Run. Можно запускать повторно.
--
--  Профили закрыты правилами безопасности (каждый видит только свой),
--  поэтому рейтинг отдают две функции: они показывают ТОЛЬКО ник, фисты,
--  лигу и скин — без id, почты, валюты и сохранений.
-- =====================================================================

create or replace function public.leaderboard(lim int default 50)
returns table(nickname text, trophies int, league text, outfit text, is_me boolean)
language sql security definer set search_path = public stable as $$
  select p.nickname, p.trophies, p.league, p.outfit, (p.id = auth.uid()) as is_me
  from public.profiles p
  where p.trophies between 0 and 9000          -- явно невозможные значения в рейтинг не попадают
  order by p.trophies desc, p.updated_at asc
  limit least(greatest(coalesce(lim, 50), 1), 100);
$$;

create or replace function public.my_rank()
returns int
language sql security definer set search_path = public stable as $$
  select (1 + count(*))::int
  from public.profiles p
  where p.trophies between 0 and 9000
    and p.trophies > (select trophies from public.profiles where id = auth.uid());
$$;

revoke all on function public.leaderboard(int) from public, anon;
revoke all on function public.my_rank() from public, anon;
grant execute on function public.leaderboard(int) to authenticated;
grant execute on function public.my_rank() to authenticated;
