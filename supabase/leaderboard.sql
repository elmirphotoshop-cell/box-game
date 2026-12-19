-- =====================================================================
--  FIST FIGHT CLUB — рейтинг и статистика игроков (данные с сервера)
--  Supabase → SQL Editor → New query → вставь целиком → Run.
--  Запускать ПОСЛЕ schema.sql. Можно запускать повторно — данные не трогает.
--
--  Источник правды — профиль игрока в таблице profiles:
--    колонки trophies / best_trophies / league / nickname / outfit
--    + снимок сохранения save.bb_prog (статистика st, серия streak, Стрелка fade).
--  Профили закрыты RLS (каждый видит только свой), поэтому рейтинг и чужую
--  статистику отдают функции ниже. Наружу уходит ТОЛЬКО публичное:
--  ник, фисты, лига, скин и боевая статистика. Без id, почты, валюты и сохранений.
-- =====================================================================

-- ---------- 0. Скины, добавленные после первой версии schema.sql ----------
-- Без этого игрок в скине «Бунтарь» не мог сохраниться на сервере и не попадал в рейтинг.
alter table public.profiles  drop constraint if exists profiles_outfit_check;
alter table public.profiles  add  constraint profiles_outfit_check
  check (outfit in ('custom','nerd','glutton','santa','cop','rapper','boss','skeleton','rebel'));
alter table public.inventory drop constraint if exists inventory_skin_ids;
alter table public.inventory add  constraint inventory_skin_ids check (
  item_type <> 'skin' or item_id in ('nerd','glutton','santa','cop','rapper','boss','skeleton','rebel'));

-- ---------- 1. Чтение снимка сохранения (без ошибок на битых данных) ----------
create or replace function public.ffc_prog(s jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb;
begin
  if s is null then return '{}'::jsonb; end if;
  if jsonb_typeof(s->'bb_prog') = 'string' then r := (s->>'bb_prog')::jsonb;
  elsif jsonb_typeof(s->'bb_prog') = 'object' then r := s->'bb_prog';
  end if;
  if r is null or jsonb_typeof(r) <> 'object' then return '{}'::jsonb; end if;
  return r;
exception when others then return '{}'::jsonb;
end $$;

-- целое число из json: не число → 0, отрицательное → 0, огромное → потолок
create or replace function public.ffc_int(j jsonb, cap int default 1000000)
returns int language plpgsql immutable set search_path = public as $$
begin
  if j is null or jsonb_typeof(j) <> 'number' then return 0; end if;
  return least(greatest(floor((j #>> '{}')::numeric), 0), cap)::int;
exception when others then return 0;
end $$;

-- публичная статистика из снимка: только боевые цифры
create or replace function public.ffc_stats(g jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'f',   public.ffc_int(g->'st'->'f'),   'w',  public.ffc_int(g->'st'->'w'),  'l',  public.ffc_int(g->'st'->'l'),
    'dr',  public.ffc_int(g->'st'->'dr'),  'ko', public.ffc_int(g->'st'->'ko'), 'pf', public.ffc_int(g->'st'->'pf'),
    'pw',  public.ffc_int(g->'st'->'pw'),  'bs', public.ffc_int(g->'st'->'bs'), 'h',  public.ffc_int(g->'st'->'h'),
    'dmg', public.ffc_int(g->'st'->'dmg', 2000000000),
    'streak',    public.ffc_int(g->'streak'),
    'fadeBest',  public.ffc_int(g->'fade'->'best'),
    'fadeTotal', public.ffc_int(g->'fade'->'total'),
    'fadeWk',    case when jsonb_typeof(g->'fade'->'wk') = 'number' then (g->'fade'->>'wk')::numeric::int else -1 end,
    'fadeWkBest',public.ffc_int(g->'fade'->'wkBest'),
    'xp',        public.ffc_int(g->'xp'));
$$;

-- ---------- 2. Все игроки, попадающие в рейтинг ----------
-- В рейтинг идёт игрок с прогрессом: хотя бы один бой или хотя бы один фист.
create or replace view public.ffc_rating with (security_invoker = false) as
  select md5(p.id::text) as pid, p.id, p.nickname, p.trophies,
         greatest(p.best_trophies, p.trophies) as best, p.league, p.outfit, p.updated_at,
         public.ffc_stats(public.ffc_prog(p.save)) as st,
         case when jsonb_typeof(p.save->'bb_look') = 'string' then left(p.save->>'bb_look', 4000) end as look   -- внешность бойца (для страницы статистики)
  from public.profiles p
  where p.trophies between 0 and 9000;          -- явно невозможные значения в рейтинг не попадают
revoke all on public.ffc_rating from public, anon, authenticated;   -- читать напрямую нельзя (там id), только через функции

-- место: сначала фисты, при равенстве — больше побед, затем кто раньше набрал
create or replace function public.ffc_rank_of(tr int, w int, at timestamptz)
returns int language sql stable security definer set search_path = public as $$
  select (1 + count(*))::int from public.ffc_rating r
  where (r.trophies > 0 or (r.st->>'f')::int > 0)
    and (r.trophies > tr
      or (r.trophies = tr and (r.st->>'w')::int > w)
      or (r.trophies = tr and (r.st->>'w')::int = w and r.updated_at < at));
$$;
revoke all on function public.ffc_rank_of(int, int, timestamptz) from public, anon, authenticated;

-- ---------- 3. Топ ----------
drop function if exists public.leaderboard(int);
create function public.leaderboard(lim int default 50)
returns table(pid text, nickname text, trophies int, best int, league text, outfit text,
              fights int, wins int, losses int, draws int, kos int, is_me boolean)
language sql security definer set search_path = public stable as $$
  select r.pid, r.nickname, r.trophies, r.best, r.league, r.outfit,
         (r.st->>'f')::int, (r.st->>'w')::int, (r.st->>'l')::int, (r.st->>'dr')::int, (r.st->>'ko')::int,
         (r.id = auth.uid())
  from public.ffc_rating r
  where r.trophies > 0 or (r.st->>'f')::int > 0
  order by r.trophies desc, (r.st->>'w')::int desc, r.updated_at asc
  limit least(greatest(coalesce(lim, 50), 1), 100);
$$;

-- моё место (0 — если меня ещё нет в рейтинге)
drop function if exists public.my_rank();
create function public.my_rank()
returns int language sql security definer set search_path = public stable as $$
  select coalesce((select case when r.trophies > 0 or (r.st->>'f')::int > 0
                               then public.ffc_rank_of(r.trophies, (r.st->>'w')::int, r.updated_at) else 0 end
                   from public.ffc_rating r where r.id = auth.uid()), 0);
$$;

-- ---------- 4. Статистика игрока (своя — без аргумента, чужая — по pid из рейтинга) ----------
drop function if exists public.player_stats(text);
create function public.player_stats(p_pid text default null)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
           'pid', r.pid, 'nickname', r.nickname, 'trophies', r.trophies, 'best', r.best,
           'league', r.league, 'outfit', r.outfit, 'updated_at', r.updated_at, 'st', r.st,
           'rank', case when r.trophies > 0 or (r.st->>'f')::int > 0
                        then public.ffc_rank_of(r.trophies, (r.st->>'w')::int, r.updated_at) else 0 end,
           'is_me', r.id = auth.uid(),
           'look', r.look)
  from public.ffc_rating r
  where (p_pid is null and r.id = auth.uid()) or (p_pid is not null and r.pid = p_pid)
  limit 1;
$$;

-- ---------- 5. Поиск по нику ----------
drop function if exists public.search_players(text);
create function public.search_players(q text)
returns table(pid text, nickname text, trophies int, league text, fights int, wins int, losses int, rnk int, is_me boolean)
language sql security definer set search_path = public stable as $$
  select r.pid, r.nickname, r.trophies, r.league,
         (r.st->>'f')::int, (r.st->>'w')::int, (r.st->>'l')::int,
         public.ffc_rank_of(r.trophies, (r.st->>'w')::int, r.updated_at),
         (r.id = auth.uid())
  from public.ffc_rating r
  where (r.trophies > 0 or (r.st->>'f')::int > 0)
    and length(trim(coalesce(q, ''))) >= 2
    and r.nickname ilike '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by r.trophies desc, (r.st->>'w')::int desc
  limit 20;
$$;

-- ---------- 6. Доступ: только вошедшим игрокам ----------
revoke all on function public.leaderboard(int)      from public, anon;
revoke all on function public.my_rank()             from public, anon;
revoke all on function public.player_stats(text)    from public, anon;
revoke all on function public.search_players(text)  from public, anon;
grant execute on function public.leaderboard(int)     to authenticated;
grant execute on function public.my_rank()            to authenticated;
grant execute on function public.player_stats(text)   to authenticated;
grant execute on function public.search_players(text) to authenticated;

-- обновить список функций и таблиц у API Supabase сразу, без ожидания
notify pgrst, 'reload schema';
