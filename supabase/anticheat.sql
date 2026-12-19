-- =====================================================================
--  FIST FIGHT CLUB — защита от накрутки валюты и фистов
--  Supabase → SQL Editor → New query → вставь целиком → Run.
--  Запускать ПОСЛЕ schema.sql и leaderboard.sql. Можно запускать повторно.
--
--  Игра сохраняет прогресс сама, поэтому изменённый телефон мог бы записать
--  себе сколько угодно гемов, монет, опыта и фистов. Этот триггер пропускает
--  только реальный темп игры: рост за сутки ограничен честным максимумом.
--  Всё, что сверх, сервер молча срезает (и в колонках, и в сохранении save).
--  Сервер боёв (ключ service_role) и SQL Editor проверку не проходят — им можно.
-- =====================================================================

-- сколько уже начислено за сегодня (UTC) каждому игроку
create table if not exists public.econ_day (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default (now() at time zone 'utc')::date,
  gems    int  not null default 0,
  coins   int  not null default 0,
  xp      int  not null default 0,
  tr      int  not null default 0,
  primary key (user_id, day)
);
alter table public.econ_day enable row level security;
revoke all on public.econ_day from public, anon, authenticated;

-- честный максимум за сутки (с запасом для самых активных игроков)
create or replace function public.ffc_caps()
returns table(gems int, coins int, xp int, tr int) language sql immutable as $$
  select 400, 60000, 30000, 1000;
$$;

create or replace function public.ffc_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb; n jsonb; c record; d record; today date := (now() at time zone 'utc')::date;
  og int; ng int; oc int; nc int; ox int; nx int; ot int; nt int; ag int; ac int; ax int; at int;
begin
  -- сервер боёв и владелец проекта — без ограничений
  if coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role', '') = 'service_role' or session_user in ('postgres', 'supabase_admin') then   -- session_user: кто подключился (функция сама работает от владельца)
    return new;
  end if;
  select * into c from public.ffc_caps();
  n := public.ffc_prog(new.save);

  if tg_op = 'INSERT' then   -- первый профиль (перенос прогресса с устройства): не больше честного стартового запаса
    nt := least(greatest(new.trophies, 0), c.tr * 2);
    ng := least(public.ffc_int(n->'d'), c.gems); nc := least(public.ffc_int(n->'g'), c.coins); nx := least(public.ffc_int(n->'xp'), c.xp);
  else
    o := public.ffc_prog(old.save);
    insert into public.econ_day (user_id, day) values (new.id, today) on conflict do nothing;
    select * into d from public.econ_day where user_id = new.id and day = today for update;
    og := public.ffc_int(o->'d');  ng := public.ffc_int(n->'d');
    oc := public.ffc_int(o->'g');  nc := public.ffc_int(n->'g');
    ox := public.ffc_int(o->'xp'); nx := public.ffc_int(n->'xp');
    ot := old.trophies;            nt := greatest(new.trophies, 0);
    -- рост — только в пределах оставшегося на сегодня; траты (уменьшение) не ограничены
    ag := greatest(0, least(ng - og, c.gems  - d.gems));  if ng > og then ng := og + ag; else ag := 0; end if;
    ac := greatest(0, least(nc - oc, c.coins - d.coins)); if nc > oc then nc := oc + ac; else ac := 0; end if;
    ax := greatest(0, least(nx - ox, c.xp    - d.xp));    if nx > ox then nx := ox + ax; else ax := 0; end if;
    at := greatest(0, least(nt - ot, c.tr    - d.tr));    if nt > ot then nt := ot + at; else at := 0; end if;
    update public.econ_day set gems = gems + ag, coins = coins + ac, xp = xp + ax, tr = tr + at where user_id = new.id and day = today;
  end if;

  -- рекорд фистов не может обогнать честные фисты
  new.best_trophies := greatest(nt, least(new.best_trophies, case when tg_op = 'UPDATE' then greatest(old.best_trophies, nt) else nt end));
  new.gems := ng; new.coins := nc; new.xp := nx; new.trophies := nt;
  -- те же числа в сохранении (только если оно есть — пустой профиль не трогаем)
  if n <> '{}'::jsonb then
    n := jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(n, '{d}', to_jsonb(ng)), '{g}', to_jsonb(nc)), '{xp}', to_jsonb(nx)), '{tr}', to_jsonb(nt)), '{best}', to_jsonb(new.best_trophies));
    new.save := jsonb_set(new.save, '{bb_prog}', to_jsonb(n::text));
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles
  for each row execute function public.ffc_guard();

-- старые записи по дням не нужны дольше недели
delete from public.econ_day where day < (now() at time zone 'utc')::date - 7;

notify pgrst, 'reload schema';
