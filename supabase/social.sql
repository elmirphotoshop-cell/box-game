-- =====================================================================
--  FIST FIGHT CLUB — друзья и жалобы на игроков
--  Supabase → SQL Editor → New query → вставь целиком → Run.
--  Запускать ПОСЛЕ schema.sql и leaderboard.sql. Можно запускать повторно.
--  Игроки знают друг друга только по pid (md5 от id) — настоящий id наружу не уходит.
-- =====================================================================

-- ---------- ЖАЛОБЫ ----------
create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  reporter    uuid        not null references auth.users (id) on delete cascade,
  target      uuid        not null references auth.users (id) on delete cascade,
  nickname    text        not null default '',
  reason      text        not null check (reason in ('nick','cheat','other')),
  created_at  timestamptz not null default now()
);
create index if not exists reports_target_idx on public.reports (target, created_at desc);
alter table public.reports enable row level security;
revoke all on public.reports from public, anon, authenticated;   -- читать жалобы может только владелец проекта (Table Editor)

drop function if exists public.report_player(text, text);
create function public.report_player(p_pid text, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare t uuid; nk text;
begin
  if auth.uid() is null then return 'auth'; end if;
  if p_reason not in ('nick','cheat','other') then return 'bad'; end if;
  select id, nickname into t, nk from public.profiles where md5(id::text) = p_pid;
  if t is null then return 'not_found'; end if;
  if t = auth.uid() then return 'self'; end if;
  if (select count(*) from public.reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 20 then return 'limit'; end if;
  if exists (select 1 from public.reports where reporter = auth.uid() and target = t and reason = p_reason and created_at > now() - interval '1 day') then return 'ok'; end if;
  insert into public.reports (reporter, target, nickname, reason) values (auth.uid(), t, coalesce(nk, ''), p_reason);
  return 'ok';
end $$;

-- ---------- ДРУЗЬЯ ----------
-- одна строка на пару: a < b; status pending — заявка от requested_by, accepted — друзья
create table if not exists public.friendships (
  a            uuid        not null references auth.users (id) on delete cascade,
  b            uuid        not null references auth.users (id) on delete cascade,
  status       text        not null check (status in ('pending','accepted')),
  requested_by uuid        not null,
  created_at   timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
alter table public.friendships enable row level security;
revoke all on public.friendships from public, anon, authenticated;   -- только через функции ниже

-- мой pid (md5 от id): нужен игре, чтобы слушать свой канал приглашений
drop function if exists public.my_pid();
create function public.my_pid()
returns text language sql security definer set search_path = public stable as $$
  select case when auth.uid() is null then null else md5(auth.uid()::text) end;
$$;

-- заявка в друзья (или принятие встречной)
drop function if exists public.friend_add(text);
create function public.friend_add(p_pid text)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid; x uuid; y uuid; st text; rb uuid;
begin
  if me is null then return 'auth'; end if;
  select id into t from public.profiles where md5(id::text) = p_pid;
  if t is null then return 'not_found'; end if;
  if t = me then return 'self'; end if;
  x := least(me, t); y := greatest(me, t);
  select status, requested_by into st, rb from public.friendships where a = x and b = y;
  if st = 'accepted' then return 'friends'; end if;
  if st = 'pending' and rb <> me then update public.friendships set status = 'accepted' where a = x and b = y; return 'friends'; end if;
  if st = 'pending' then return 'sent'; end if;
  if (select count(*) from public.friendships where (a = me or b = me)) >= 200 then return 'limit'; end if;
  insert into public.friendships (a, b, status, requested_by) values (x, y, 'pending', me);
  return 'sent';
end $$;

-- ответ на заявку
drop function if exists public.friend_respond(text, boolean);
create function public.friend_respond(p_pid text, p_ok boolean)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid; x uuid; y uuid;
begin
  if me is null then return 'auth'; end if;
  select id into t from public.profiles where md5(id::text) = p_pid;
  if t is null then return 'not_found'; end if;
  x := least(me, t); y := greatest(me, t);
  if p_ok then update public.friendships set status = 'accepted' where a = x and b = y and status = 'pending' and requested_by = t;
  else delete from public.friendships where a = x and b = y and status = 'pending' and requested_by = t; end if;
  return 'ok';
end $$;

-- удалить из друзей / отозвать заявку
drop function if exists public.friend_remove(text);
create function public.friend_remove(p_pid text)
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid;
begin
  if me is null then return 'auth'; end if;
  select id into t from public.profiles where md5(id::text) = p_pid;
  if t is null then return 'not_found'; end if;
  delete from public.friendships where a = least(me, t) and b = greatest(me, t);
  return 'ok';
end $$;

-- список: друзья, входящие и исходящие заявки (ник, фисты, лига, внешность)
drop function if exists public.friends_list();
create function public.friends_list()
returns table(pid text, nickname text, trophies int, league text, look text, kind text)
language sql security definer set search_path = public stable as $$
  select md5(p.id::text), p.nickname, p.trophies, p.league,
         case when jsonb_typeof(p.save->'bb_look') = 'string' then left(p.save->>'bb_look', 4000) end,
         case when f.status = 'accepted' then 'friend' when f.requested_by = auth.uid() then 'out' else 'in' end
  from public.friendships f
  join public.profiles p on p.id = case when f.a = auth.uid() then f.b else f.a end
  where auth.uid() in (f.a, f.b)
  order by (f.status = 'accepted') desc, p.trophies desc;
$$;

revoke all on function public.report_player(text, text)   from public, anon;
revoke all on function public.my_pid()                    from public, anon;
revoke all on function public.friend_add(text)            from public, anon;
revoke all on function public.friend_respond(text, boolean) from public, anon;
revoke all on function public.friend_remove(text)         from public, anon;
revoke all on function public.friends_list()              from public, anon;
grant execute on function public.report_player(text, text)   to authenticated;
grant execute on function public.my_pid()                    to authenticated;
grant execute on function public.friend_add(text)            to authenticated;
grant execute on function public.friend_respond(text, boolean) to authenticated;
grant execute on function public.friend_remove(text)         to authenticated;
grant execute on function public.friends_list()              to authenticated;

notify pgrst, 'reload schema';
