import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { leagueOf, LEAGUES, rankedReward, RewardOut } from "./game/combat";

/**
 * Запись результата боя в Supabase. Ключ service_role есть только у сервера:
 * игрок не может сам начислить себе победу из консоли браузера.
 */
let sb: SupabaseClient | null = null;
export function supa(): SupabaseClient | null {
  if (sb) return sb;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return sb;
}

/** Проверка токена игрока: id берём из Supabase Auth, а не со слов клиента. */
export async function verifyUser(token: unknown): Promise<{ id: string; anonymous: boolean } | null> {
  const s = supa();
  if (!s || typeof token !== "string" || !token) return null;
  try {
    const { data, error } = await s.auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, anonymous: !!(data.user as any).is_anonymous };
  } catch { return null; }
}

export interface ProfileSnap { trophies: number; best: number; streak: number; leagueSeen: number; nickname: string; skin: string; buffs?: string[] | null; blv?: Record<string, number> | null; }

/** Профиль из базы: фисты, рекорд, серия побед и последняя увиденная лига (из снимка сохранения). */
export async function loadProfile(userId: string): Promise<ProfileSnap | null> {
  const s = supa(); if (!s || !userId) return null;
  const { data, error } = await s.from("profiles").select("trophies,best_trophies,nickname,outfit,save").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  let prog: any = {};
  try { prog = JSON.parse((data.save && (data.save as any).bb_prog) || "{}") || {}; } catch { prog = {}; }
  return {
    trophies: data.trophies | 0, best: data.best_trophies | 0, nickname: data.nickname, skin: data.outfit,
    streak: prog.streak | 0, leagueSeen: typeof prog.leagueSeen === "number" ? prog.leagueSeen : leagueOf(data.trophies | 0),
    buffs: Array.isArray(prog.buffs) ? prog.buffs.filter((x: unknown) => typeof x === "string") : null,   // какие баффы у игрока есть (для проверки набора)
    blv: prog.blv && typeof prog.blv === "object" ? prog.blv : null,
  };
}

/**
 * Начисляет результат одному игроку: фисты, рекорд, лигу, Fist Coin, Fist Gem за новую лигу
 * и те же числа в снимок сохранения (save.bb_prog), чтобы игра на телефоне получила их при синхронизации.
 */
export async function applyResult(userId: string, result: "win" | "draw" | "loss", ko: boolean, fallback: ProfileSnap): Promise<RewardOut> {
  const s = supa();
  if (!s || !userId) return rankedReward(fallback, result, ko);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await s.from("profiles").select("trophies,best_trophies,coins,gems,save,updated_at").eq("id", userId).maybeSingle();
    if (error || !data) break;
    let save: any = data.save || {}, prog: any = {};
    try { prog = JSON.parse(save.bb_prog || "{}") || {}; } catch { prog = {}; }
    const rw = rankedReward({ trophies: data.trophies | 0, best: data.best_trophies | 0, streak: prog.streak | 0,
      leagueSeen: typeof prog.leagueSeen === "number" ? prog.leagueSeen : leagueOf(data.trophies | 0) }, result, ko);
    prog.tr = rw.trophies; prog.best = rw.best; prog.streak = rw.streak; prog.leagueSeen = rw.leagueSeen;
    prog.g = Math.max(0, (typeof prog.g === "number" ? prog.g : data.coins | 0) + rw.coins);
    prog.d = Math.max(0, (typeof prog.d === "number" ? prog.d : data.gems | 0) + rw.gems);
    save = Object.assign({}, save, { bb_prog: JSON.stringify(prog) });
    // оптимистичная блокировка: если игра на телефоне успела сохранить профиль между чтением и записью — читаем заново
    const upd = await s.from("profiles").update({
      trophies: rw.trophies, best_trophies: rw.best, league: LEAGUES[leagueOf(rw.trophies)].n,
      coins: prog.g, gems: prog.d, save,
    }).eq("id", userId).eq("updated_at", data.updated_at).select("id");
    if (!upd.error && upd.data && upd.data.length) return rw;
  }
  console.warn("[supabase] не удалось записать результат для", userId);
  return rankedReward(fallback, result, ko);
}

/** История боёв (таблица matches из supabase/pvp.sql). Если таблицы нет — просто пропускаем. */
export async function recordMatch(roomId: string, how: string, winner: string | null, loser: string | null, drawIds: string[]) {
  const s = supa(); if (!s) return;
  const row = winner || loser ? { room_id: roomId, how, winner, loser }
    : { room_id: roomId, how, winner: drawIds[0] || null, loser: drawIds[1] || null };
  const { error } = await s.from("matches").insert(row);
  if (error && !/does not exist|schema cache/i.test(error.message)) console.warn("[supabase] matches:", error.message);
}
