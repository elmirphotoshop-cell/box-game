/**
 * Боевые параметры FIST FIGHT CLUB — перенесены из index.html один в один.
 * MD[цель][удар] = [замах мс, выброс мс, возврат мс, базовый урон, стамина, «взрыв»]
 * (в игре: const MD, MOVES, RANGE_BY, PUNCH_SPEED, REGEN_MULT, CH_EARLY/CH_LATE, PARRY_*, HB, pickZone).
 */
export type Target = "head" | "body";
export interface MoveInfo { side: number; kind: string; sp: string | null; second: boolean; feint: number; }

export const MD: Record<Target, Record<string, [number, number, number, number, number, number]>> = {
  head: {backfistL:[360,70,260,75,15,16],backfistR:[380,70,270,75,16,17],elbowL:[260,80,320,40,18,18],elbowR:[270,80,330,40,19,19],overhandL:[480,80,380,80,16,17],overhandR:[500,80,390,80,17,18],fjOverL:[600,80,380,80,18,18],fjOverR:[620,80,390,80,19,19],fjHookL:[560,80,360,50,17,17],fjHookR:[580,80,370,60,18,18],spinElL:[460,90,400,75,22,22],spinElR:[480,90,410,75,23,23],upElL:[320,80,340,40,19,19],upElR:[340,80,350,40,20,20],downElL:[400,80,370,40,20,20],downElR:[420,80,380,40,21,21],dblBackL:[380,70,120,15,24,24],dblBackR:[400,70,120,15,25,25],dbl2L:[300,70,300,75,0,0],dbl2R:[310,70,310,75,0,0],jab:[220,70,210,15,6,8],straight:[300,75,290,40,10,12],hookL:[340,80,330,50,12,14],hookR:[360,80,350,60,14,15],upL:[380,85,360,50,15,16],upR:[400,85,380,60,16,17]},
  body: {backfistL:[360,70,260,75,15,16],backfistR:[380,70,270,75,16,17],elbowL:[260,80,320,40,18,18],elbowR:[270,80,330,40,19,19],jab:[230,70,220,15,6,8],straight:[310,75,300,40,10,12],hookL:[350,80,340,50,12,14],hookR:[370,80,355,60,14,15],upL:[370,85,350,50,14,15],upR:[390,85,370,60,15,16]}
};

export const MOVES: Record<string, MoveInfo> = {jab:{side:0,kind:"straight",sp:null,second:false,feint:0},straight:{side:1,kind:"straight",sp:null,second:false,feint:0},hookL:{side:0,kind:"hook",sp:null,second:false,feint:0},hookR:{side:1,kind:"hook",sp:null,second:false,feint:0},upL:{side:0,kind:"upper",sp:null,second:false,feint:0},upR:{side:1,kind:"upper",sp:null,second:false,feint:0},backfistL:{side:0,kind:"hook",sp:"backfist",second:false,feint:0},backfistR:{side:1,kind:"hook",sp:"backfist",second:false,feint:0},elbowL:{side:0,kind:"hook",sp:"elbow",second:false,feint:0},elbowR:{side:1,kind:"hook",sp:"elbow",second:false,feint:0},overhandL:{side:0,kind:"hook",sp:"overhand",second:false,feint:0},overhandR:{side:1,kind:"hook",sp:"overhand",second:false,feint:0},fjOverL:{side:0,kind:"hook",sp:"fjOver",second:false,feint:0.28},fjOverR:{side:1,kind:"hook",sp:"fjOver",second:false,feint:0.28},fjHookL:{side:0,kind:"hook",sp:"fjHook",second:false,feint:0.26},fjHookR:{side:1,kind:"hook",sp:"fjHook",second:false,feint:0.26},spinElL:{side:0,kind:"hook",sp:"spinEl",second:false,feint:0},spinElR:{side:1,kind:"hook",sp:"spinEl",second:false,feint:0},upElL:{side:0,kind:"upper",sp:"upEl",second:false,feint:0},upElR:{side:1,kind:"upper",sp:"upEl",second:false,feint:0},downElL:{side:0,kind:"hook",sp:"downEl",second:false,feint:0},downElR:{side:1,kind:"hook",sp:"downEl",second:false,feint:0},dblBackL:{side:0,kind:"hook",sp:"dblBack",second:false,feint:0},dblBackR:{side:1,kind:"hook",sp:"dblBack",second:false,feint:0},dbl2L:{side:0,kind:"hook",sp:"dblBack",second:true,feint:0},dbl2R:{side:1,kind:"hook",sp:"dblBack",second:true,feint:0}};

export const RANGE_BY: Record<string, number> = {jab:2.9,straight:2.9,hookL:2.5,hookR:2.5,upL:2.5,upR:2.5,backfistL:2.7,backfistR:2.7,elbowL:2.1,elbowR:2.1,overhandL:2.6,overhandR:2.6,fjOverL:2.6,fjOverR:2.6,fjHookL:2.5,fjHookR:2.5,spinElL:2.05,spinElR:2.05,upElL:2.1,upElR:2.1,downElL:2.15,downElR:2.15,dblBackL:2.7,dblBackR:2.7,dbl2L:2.7,dbl2R:2.7};

/** Ускорение фаз удара относительно таблицы MD (PUNCH_SPEED в игре). */
export const PUNCH_SPEED = { startup: 1.3, active: 1.45, recovery: 1.8 };
/** Стамина и «взрыв». */
export const TOT_MAX = 100, BURST_MAX = 40, REGEN_MULT = 3.9;
export const REGEN = { idle: 7.5, moving: 4.5, guard: 1.5, punch: 0, burst: 22 };   // × REGEN_MULT в секунду
export const LOW_STAMINA = 25;           // ниже — удары на 15% медленнее и на 15% слабее
export const EXHAUST_TIME = 1.2;         // «НЕТ СИЛ»
/** Здоровье: голова и корпус по 1000. */
export const HP_MAX = 1000;
/** Время боя, арена, дистанции. */
export const FIGHT_TIME = 180, ARENA_R = 3.7, MINDIST = 1.9;
export const MOVE_SPEED = 4.2 * 0.9;     // м/с в игре (без баффов)
/** Встречный удар: попадание в начало или конец чужого удара. */
export const CH_EARLY = { ms: 65, mult: 5, jab: 3 }, CH_LATE = { ms: 80, mult: 3, jab: 2 };
/** Парирование: блок поставлен не раньше чем за 0,3 с до удара; контрудар в течение 0,2 с ×2 урона и замах ×0,5. */
export const PARRY_WIN = 0.3, PARRY_COUNTER = 0.2, PARRY_MULT = 2, PARRY_OPEN = 0.6;   // спарированный соперник открыт 0,6 с
/** Прочность блока: 200 + «Стальной блок» (до +100 на 5-м уровне). */
export const GUARD_BASE = 200;
/** Зоны: челюсть ×1,4, печень и солнечное сплетение ×1,3. */
export const HB = { jaw: 1.4, organ: 1.3 };
/** Блок: пропускает 15% урона, тратит стамину 8 + 16% базы и прочность блока 110% базы. */
export const BLOCK_CHIP = 0.15, GUARD_REGEN = 16 /* не используется: блок восстанавливается как стамина (REGEN × REGEN_MULT) */, GUARD_DELAY = 1.2, GUARD_BREAK_DELAY = 1.6, GUARD_BREAK_STUN = 0.7, GUARD_UNLOCK = 30;
/** Промах бэкфистом / крутящимся локтем: 100 мс открыт, урон по тебе ×6 (двойной бэкфист ×7). */
export const WHIFF_WINDOW = 0.1;
/** Рывок (специальный приём): быстрый шаг к сопернику; следующий удар той же рукой ×2,5, встречный удар по рывку тоже ×2,5. */
export const DASH = { time: 0.15, speed: 9, risk: 0.36, keep: 2.2, mult: 2.5, cost: 12, burst: 8 };
/** Крутящиеся удары: пока крутишься (замах) — удар по тебе ×6, двойной бэкфист ×7. */
export const SPIN_SP: Record<string, number> = { backfist: 6, spinEl: 6, dblBack: 7 };
/** Запас дистанции на задержку сети (в игре касание проверяется по реальной геометрии перчатки). */
export const NET_RANGE_TOLERANCE = 0.25;
/** Сечки (только попадание в голову), как cutChance() в игре: хуки 10%, все локти 40%, бэкфисты и оверхенды 5%, прямые и апперкоты — никогда.
 *  Не больше 2 сечек на бровь; удар по рассечённой стороне ×1,5 за каждую сечку. */
export const CUT_SP: Record<string, number> = { elbow: 0.4, spinEl: 0.4, upEl: 0.4, downEl: 0.4, backfist: 0.05, dblBack: 0.05, overhand: 0.05, fjOver: 0.05, fjHook: 0.1 };
export const CUT_MAX = 2, CUT_DMG = 1.5;
export function cutChance(move: string): number { const M = MOVES[move]; if (!M) return 0; return M.sp ? (CUT_SP[M.sp] || 0) : M.kind === "hook" ? 0.1 : 0; }

export function pickZone(target: Target, side: number): string {
  const S = side ? "L" : "R";
  const w: [string, number][] = target === "head"
    ? [["head", 0.6], ["eye" + S, 0.2], ["jaw", 0.2]]
    : [["liver", 0.22], ["solar", 0.22], ["center", 0.56]];
  let r = Math.random();
  for (const [n, p] of w) { r -= p; if (r <= 0) return n; }
  return w[0][0];
}

/** Тайминги удара так же, как в Fighter.punch() для игрока. */
export function punchTiming(move: string, target: Target, lowSt: boolean, parry: boolean) {
  const D = MD[target][move];
  const k = (lowSt ? 1.15 : 1) / 1000;
  return {
    wind: D[0] * k / PUNCH_SPEED.startup * (parry ? 0.5 : 1),
    ext: D[1] * k / PUNCH_SPEED.active,
    rec: D[2] * k / PUNCH_SPEED.recovery,
    base: D[3], cost: D[4], burst: D[5],
    feint: MOVES[move].feint ? MOVES[move].feint * k * 1000 : 0,
  };
}

/* ---------- трофейные лиги и награды за рейтинговый бой (rankedReward в игре) ---------- */
export const LEAGUES = [
  { n: "БРОНЗА", min: 0 }, { n: "СЕРЕБРО", min: 300 }, { n: "ЗОЛОТО", min: 800 },
  { n: "ПЛАТИНА", min: 1500 }, { n: "АЛМАЗ", min: 2500 }, { n: "ЧЕМПИОН", min: 4000 },
];
export function leagueOf(tr: number): number { let i = 0; for (let k = 0; k < LEAGUES.length; k++) if (tr >= LEAGUES[k].min) i = k; return i; }
export const TR_WIN = [15, 13, 11, 9, 7, 5], TR_LOSS = [5, 7, 8, 9, 9, 9];
export const NEWBIE_PROTECT = 300;       // ниже 300 фистов поражение фисты не отнимает
export const LEAGUE_PROMO_GEMS = 10;     // за каждую новую лигу
export const SKIN_IDS = ["rebel", "nerd", "glutton", "santa", "cop", "rapper", "boss", "skeleton"];

export interface RewardIn { trophies: number; best: number; streak: number; leagueSeen: number; }
export interface RewardOut { dt: number; coins: number; gems: number; streak: number; streakBonus: number; trophies: number; best: number; leagueSeen: number; league: string; promo: boolean; }
/** won/draw/lost + ko (нокаут или тех. нокаут). Ровно как rankedReward() в игре. */
export function rankedReward(p: RewardIn, result: "win" | "draw" | "loss", ko: boolean): RewardOut {
  const me = Math.max(0, p.trophies | 0), tier = Math.min(5, Math.floor(me / 1000));
  let dt = 0, coins = 0, sb = 0, streak = p.streak | 0;
  if (result === "win") { streak++; sb = streak >= 2 ? Math.min(10, streak - 1) : 0; dt = TR_WIN[tier] - (ko ? 0 : 3) + sb; coins = 40 + (ko ? 15 : 0); }
  else if (result === "draw") { dt = 0; coins = 20; }
  else { streak = 0; dt = me < NEWBIE_PROTECT ? 0 : -TR_LOSS[tier]; coins = 12; }
  const trophies = Math.max(0, me + dt), before = leagueOf(me), after = leagueOf(trophies);
  let leagueSeen = p.leagueSeen | 0, gems = 0, promo = false;
  if (after > leagueSeen) { gems = LEAGUE_PROMO_GEMS * (after - leagueSeen); leagueSeen = after; promo = true; }
  return { dt: trophies - me, coins, gems, streak, streakBonus: sb, trophies, best: Math.max(p.best | 0, trophies), leagueSeen, league: LEAGUES[after].n, promo: promo && after > before };
}

/* ---------- баффы (как BUFFS / BUFF_LV в игре): сила по уровню 1–5 ---------- */
export const BUFF_LV: Record<string, number[]> = {fastStart:[10,14,18,21,25],steelGuard:[20,40,60,80,100],ironWill:[6,8,11,13,15],adrenaline:[6,8,11,13,15],secondWind:[16,22,28,34,40],
  cutMaster:[10,14,18,21,25],finisher:[12,16,21,25,30],efficient:[16,22,28,34,40],rage:[20,27,35,42,50],blockHeal:[14,19,25,30,35],
  regen:[40,55,70,85,100],desperado:[2,2.25,2.5,2.75,3],infStamina:[4,5.5,7,8.5,10],ironGuard:[6,8,10,12.5,15],bodySnatch:[20,25,30,35,40],momentum:[1,1.25,1.5,1.75,2],thorns:[30,35,40,45,50]};
/** «Ярость» — секунды; «Разгон» — сколько раз копится; «Удар по дыханию» — ниже этой доли стамину не снимает; «Регенерация» — доля лечения после первого раза. Как в игре. */
export const RAGE_T = 4, SNATCH_EVERY = 3, REGEN_NEXT = 1, REGEN_T = 5;   // «Регенерация»: каждые 5 с без чистого удара — полное лечение уровня
export const MAX_KIT = 3;
/** Набор на бой: до 3 разных известных баффов; если известен список купленных (из сохранения) — только из него. Уровни 1–5. */
export function sanitizeKit(kit: unknown, blv: unknown, owned?: string[] | null, ownedLv?: Record<string, number> | null): { buffs: string[]; blv: Record<string, number> } {
  const out: string[] = [], lv: Record<string, number> = {};
  if (Array.isArray(kit)) for (const id of kit) {
    if (typeof id !== "string" || !BUFF_LV[id] || out.includes(id)) continue;
    if (owned && !owned.includes(id)) continue;
    out.push(id); if (out.length >= MAX_KIT) break;
  }
  for (const id of out) {
    let L = Math.floor(Number(blv && typeof blv === "object" ? (blv as any)[id] : 1) || 1);
    if (ownedLv) L = Math.min(L, Math.floor(Number(ownedLv[id]) || 1));
    lv[id] = Math.max(1, Math.min(5, L));
  }
  return { buffs: out, blv: lv };
}
