import { Room, Client } from "@colyseus/core";
import { BoxingState, FighterState } from "./schema/BoxingState";
import {
  MD, MOVES, RANGE_BY, Target, TOT_MAX, BURST_MAX, REGEN_MULT, REGEN, LOW_STAMINA, EXHAUST_TIME, HP_MAX,
  FIGHT_TIME, ARENA_R, MINDIST, MOVE_SPEED, CH_EARLY, CH_LATE, PARRY_WIN, PARRY_COUNTER, PARRY_MULT, HB,
  BLOCK_CHIP, GUARD_BASE, PARRY_OPEN, GUARD_DELAY, GUARD_BREAK_DELAY, GUARD_BREAK_STUN, GUARD_UNLOCK, WHIFF_WINDOW,
  NET_RANGE_TOLERANCE, DASH, SPIN_SP, pickZone, punchTiming, rankedReward, RewardOut, BUFF_LV, sanitizeKit, cutChance, CUT_MAX, CUT_DMG, RAGE_T, SNATCH_EVERY, REGEN_NEXT, REGEN_T,
} from "../game/combat";
import { applyResult, recordMatch, ProfileSnap } from "../supabase";

const TICK = 1000 / 30;          // серверная симуляция 30 раз в секунду
const COUNTDOWN = 4;             // обратный отсчёт перед боем, с (игра за это время «входит» на ринг)
const SPAWN_Z = 1;               // в игре игрок стоит в (0,0,1), соперник — в (0,0,-1)

/** Текущий удар бойца (серверная копия того, что в игре лежит в Fighter.atk). */
interface Attack {
  id: number; move: string; target: Target; kind: string; side: number; sp: string | null; second: boolean;
  wind: number; ext: number; rec: number; base: number; cost: number; parry: boolean; lowSt: boolean; feint: number;
  resolved: boolean; dashM: number;
}
/** Всё, что сервер помнит о бойце помимо синхронизируемого состояния. */
interface Sim {
  fs: FighterState; client: Client; userId: string; verified: boolean; profile: ProfileSnap;
  atk: Attack | null; t: number; hurtDur: number; stunDur: number;
  regenDelay: number; burstDelay: number; regenPause: number; guardDelay: number;
  parryT: number; pressT: number; whiffT: number; whiffM: number; lastPosAt: number;
  dashT: number; dashRiskT: number; dashBuffT: number; dashSide: number;
  buffs: Set<string>; blv: Record<string, number>; rageT: number; momN: number; inRow: number; ndH: number; ndB: number; rgH: number; rgB: number; cutL: number; cutR: number; snN: number;
}

const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class BoxingRoom extends Room<{ state: BoxingState }> {
  maxClients = 2;
  state = new BoxingState();
  private tickets = new Set<string>();
  private sims = new Map<string, Sim>();
  private time = 0;               // часы боя, с
  private ended = false;

  onCreate(options: any) {
    for (const t of (options && options.tickets) || []) this.tickets.add(String(t));
    this.setPrivate(true);
    this.setPatchRate(50);                                    // состояние уходит игрокам 20 раз в секунду
    this.setSimulationInterval((dt) => this.update(dt / 1000), TICK);
    this.state.timeLeft = FIGHT_TIME;

    this.onMessage("s", (c, m) => this.onState(c, m));        // позиция, джойстик, кнопка блока
    this.onMessage("p", (c, m) => this.onPunch(c, m));        // начало удара
    this.onMessage("dash", (c, m) => this.onDash(c, m));      // рывок (специальный приём)
    this.onMessage("pi", (c, m) => c.send("po", { ts: m && m.ts }));
    this.onMessage("bye", (c) => c.leave());

    // второй игрок так и не пришёл — бой отменяется
    this.clock.setTimeout(() => {
      if (this.state.phase === "waiting") { this.broadcast("cancel", { reason: "noopp" }); this.disconnect(); }
    }, 25_000);
  }

  /** В комнату пускаем только по билету, который выдала очередь (чужой не зайдёт по id комнаты). */
  onAuth(_client: Client, options: any) {
    const t = options && String(options.ticket);
    if (!t || !this.tickets.has(t)) throw new Error("Нет билета на этот бой");
    this.tickets.delete(t);
    return true;
  }

  onJoin(client: Client, o: any) {
    const slot = this.state.players.size;
    const fs = new FighterState();
    fs.sessionId = client.sessionId; fs.slot = slot;
    fs.nickname = String(o.nickname || "Боксёр").slice(0, 16);
    fs.trophies = Math.max(0, Math.floor(num(o.trophies)));
    fs.league = String(o.league || "БРОНЗА");
    fs.skin = String(o.skin || "custom");
    fs.look = typeof o.look === "string" ? o.look : "{}";
    fs.x = 0; fs.z = slot === 0 ? SPAWN_Z : -SPAWN_Z;
    this.state.players.set(client.sessionId, fs);
    const profile: ProfileSnap = o.profile || { trophies: fs.trophies, best: fs.trophies, streak: 0, leagueSeen: 0, nickname: fs.nickname, skin: fs.skin };
    this.sims.set(client.sessionId, {
      fs, client, userId: String(o.userId || ""), verified: !!o.verified, profile,
      atk: null, t: 0, hurtDur: 0, stunDur: 0, regenDelay: 0, burstDelay: 0, regenPause: 0, guardDelay: 0,
      parryT: 0, pressT: -9, whiffT: 0, whiffM: 1, lastPosAt: Date.now(),
      dashT: 0, dashRiskT: 0, dashBuffT: 0, dashSide: 0,
      ...(() => { const k = sanitizeKit(o.buffs, o.blv); return { buffs: new Set(k.buffs), blv: k.blv }; })(),
      rageT: 0, momN: 0, inRow: 0, ndH: 0, ndB: 0, rgH: 0, rgB: 0, cutL: 0, cutR: 0, snN: 0,
    });
    { const sm = this.sims.get(client.sessionId)!; fs.guardE = this.guardMax(sm); }   // полный блок с учётом баффа
    if (this.state.players.size === 2) this.beginCountdown();
  }

  async onLeave(client: Client) {
    const fs = this.state.players.get(client.sessionId);
    if (fs) fs.connected = false;
    if (this.ended) return;
    const ph = this.state.phase;
    if (ph === "countdown" || ph === "fight") {
      const other = [...this.sims.values()].find(s => s.fs.sessionId !== client.sessionId);
      await this.finish(other ? other.fs.sessionId : "", "dc");      // техническая победа оставшемуся
    } else if (ph === "waiting") {
      this.broadcast("cancel", { reason: "left" });
      this.disconnect();
    }
  }

  /* ---------- старт ---------- */
  private beginCountdown() {
    this.lock();
    this.state.phase = "countdown";
    this.state.countdown = COUNTDOWN;
    for (const s of this.sims.values()) {
      const opp = this.opp(s)!;
      s.client.send("start", {
        slot: s.fs.slot, time: FIGHT_TIME, countdown: COUNTDOWN, me: { buffs: [...s.buffs], blv: s.blv },
        opp: { nickname: opp.fs.nickname, trophies: opp.fs.trophies, league: opp.fs.league, skin: opp.fs.skin, look: opp.fs.look, buffs: [...opp.buffs], blv: opp.blv },
      });
    }
  }

  private opp(s: Sim): Sim | undefined { for (const o of this.sims.values()) if (o !== s) return o; return undefined; }

  /* ---------- баффы: те же условия и сила, что Fighter.buffOn()/bv() в игре ---------- */
  private guardMax(s: Sim) { return GUARD_BASE + (s.buffs.has("steelGuard") ? this.bv(s, "steelGuard") : 0); }   // «Стальной блок»: +20…+100
  private bv(s: Sim, id: string) { const L = s.blv[id] || 1; return BUFF_LV[id][Math.min(5, Math.max(1, L)) - 1]; }
  private lowHp(s: Sim) { return s.fs.headHp < 300 || s.fs.bodyHp < 300; }
  private bOn(s: Sim, id: string): boolean {
    if (!s.buffs.has(id)) return false;
    const el = this.state.phase === "fight" ? this.time : 0, o = this.opp(s);
    switch (id) {
      case "steelGuard": case "cutMaster": case "efficient": case "blockHeal": case "bodySnatch": case "thorns": case "regen": return true;
      case "fastStart": return el < 30;
      case "infStamina": return el < this.bv(s, "infStamina");
      case "ironGuard": return el < this.bv(s, "ironGuard");
      case "finisher": return !!o && (o.fs.headHp < 400 || o.fs.bodyHp < 400);
      case "desperado": return s.fs.headHp < 100 || s.fs.bodyHp < 100;
      case "rage": return s.rageT > 0;
      case "momentum": return s.momN > 0;
    }
    return this.lowHp(s);   // ironWill, adrenaline, secondWind
  }
  /** Скорость ударов: «Адреналин», «Ярость», «Разгон». */
  private speed(s: Sim) {
    let m = this.bOn(s, "adrenaline") ? 1 + this.bv(s, "adrenaline") / 100 : 1;
    if (s.rageT > 0) m *= 1 + this.bv(s, "rage") / 100;
    if (s.buffs.has("momentum")) m *= 1 + this.bv(s, "momentum") / 100 * s.momN;
    return m;
  }

  /* ---------- ввод игроков ---------- */
  /** Координаты приходят в мире игрока; для слота 1 мир повёрнут на 180°. Сервер ограничивает скорость, арену и сближение. */
  private onState(client: Client, m: any) {
    const s = this.sims.get(client.sessionId); if (!s || !m || this.ended) return;
    const fs = s.fs, flip = fs.slot === 1 ? -1 : 1;
    const wb = m.wb === "high" || m.wb === "low" ? m.wb : "";
    if (wb !== fs.wantBlock) { if (wb) s.pressT = this.time; fs.wantBlock = wb; }   // момент нажатия блока — для парирования
    fs.mx = clamp(num(m.mx), -1, 1); fs.my = clamp(num(m.my), -1, 1);
    if (fs.state === "ko") return;
    let x = num(m.x, fs.x * flip) * flip, z = num(m.z, fs.z * flip) * flip;
    const now = Date.now(), el = Math.min(0.5, (now - s.lastPosAt) / 1000); s.lastPosAt = now;
    const maxStep = MOVE_SPEED * 1.6 * el + 0.25 + (s.dashT > -0.3 ? DASH.speed * DASH.time : 0);   // запас на неровную доставку пакетов и на рывок
    let dx = x - fs.x, dz = z - fs.z; const d = Math.hypot(dx, dz);
    if (d > maxStep) { x = fs.x + dx / d * maxStep; z = fs.z + dz / d * maxStep; }
    const r = Math.hypot(x, z); if (r > ARENA_R) { x *= ARENA_R / r; z *= ARENA_R / r; }
    const o = this.opp(s);
    if (o) { const ox = x - o.fs.x, oz = z - o.fs.z, od = Math.hypot(ox, oz) || 1e-3;
      if (od < MINDIST) { x = o.fs.x + ox / od * MINDIST; z = o.fs.z + oz / od * MINDIST; } }
    fs.x = x; fs.z = z; fs.vx = clamp(num(m.vx) * flip, -8, 8); fs.vz = clamp(num(m.vz) * flip, -8, 8);
  }

  /** Начало удара: проверка состояния, стамины и «взрыва» — как Fighter.canPunch()/punch() в игре. */
  private onPunch(client: Client, m: any) {
    const s = this.sims.get(client.sessionId); if (!s || this.state.phase !== "fight" || this.ended) return;
    const a = m && m.a; if (!a) return;
    const move = String(a.move), target = a.target === "body" ? "body" : a.target === "head" ? "head" : null;
    if (!target || !MD[target][move] || !MOVES[move]) return this.deny(s, a.id);
    const fs = s.fs, M = MOVES[move];
    let chain = false;
    if (M.second) {   // второй удар двойного бэкфиста — только сразу после первого
      const A = s.atk;
      if (!(fs.state === "punch" && A && A.sp === "dblBack" && !A.second && s.t >= A.wind + A.ext)) return this.deny(s, a.id);
      chain = true;
    } else {
      const A = s.atk, inCombo = fs.state === "punch" && A && s.t >= A.wind + A.ext + 0.075;   // окно комбо-отмены
      if (fs.state !== "idle" && !inCombo) return this.deny(s, a.id);
      if (!(fs.exhaustT <= 0 && fs.stamina > 0 && fs.burst >= MD[target][move][5])) return this.deny(s, a.id);
    }
    const lowSt = fs.stamina < LOW_STAMINA;
    const parry = s.parryT > 0; if (parry) s.parryT = 0;
    const T = punchTiming(move, target, lowSt, parry);
    { const sp = this.speed(s); T.wind /= sp; T.ext /= sp; T.rec /= sp; T.feint /= sp; }   // баффы скорости
    if (!this.bOn(s, "infStamina")) fs.burst -= T.burst; s.burstDelay = 0.38; this.spend(s, T.cost);
    if (M.sp) { s.regenDelay = Math.max(s.regenDelay, 1.1); s.burstDelay = 0.7; }
    s.atk = { id: num(a.id) | 0, move, target, kind: M.kind, side: M.side, sp: M.sp, second: M.second,
      wind: T.wind, ext: T.ext, rec: T.rec, base: T.base, cost: T.cost, parry, lowSt, feint: T.feint, resolved: false, dashM: 1 };
    if (!chain && s.dashBuffT > 0 && M.side === s.dashSide) { s.atk.dashM = DASH.mult; s.dashBuffT = 0; }   // удар той же рукой после рывка ×2,5
    s.t = 0; fs.state = "punch"; fs.guard = "";
    if (!chain) {   // соперник видит удар (второй удар двойного бэкфиста его игра достраивает сама)
      const o = this.opp(s);
      if (o) o.client.send("p", { a: { id: s.atk.id, move, target, kind: M.kind, side: M.side, sp: M.sp, second: M.second, hi: !!a.hi,
        wind: T.wind, ext: T.ext, rec: T.rec, base: T.base, cost: T.cost, parry, lowSt, feint: T.feint } });
    }
  }

  /** Рывок: только из стойки, тратит стамину; ход рывка игра присылает в позициях (сервер разрешает этот бросок вперёд). */
  private onDash(client: Client, m: any) {
    const s = this.sims.get(client.sessionId); if (!s || this.state.phase !== "fight" || this.ended) return;
    const fs = s.fs;
    if (fs.state !== "idle" || fs.exhaustT > 0 || s.dashT > 0 || fs.stamina < DASH.cost) return;
    this.spend(s, DASH.cost); fs.burst = Math.max(0, fs.burst - DASH.burst); s.burstDelay = Math.max(s.burstDelay, 0.5);
    s.dashT = DASH.time; s.dashRiskT = DASH.risk; s.dashBuffT = DASH.keep; s.dashSide = m && m.side ? 1 : 0;
  }

  private deny(s: Sim, id: unknown) { s.client.send("r", { r: "deny", aid: num(id) | 0 }); }

  private spend(s: Sim, n: number) {
    if (this.bOn(s, "infStamina")) return;   // «Бездонный бак»
    s.fs.stamina = Math.max(0, s.fs.stamina - n); s.regenDelay = Math.max(s.regenDelay, 0.65);
    if (s.fs.stamina <= 0 && s.fs.exhaustT <= 0) s.fs.exhaustT = EXHAUST_TIME;
  }

  /* ---------- симуляция ---------- */
  private update(dt: number) {
    if (this.ended) return;
    const st = this.state;
    if (st.phase === "countdown") {
      st.countdown = Math.max(0, st.countdown - dt);
      if (st.countdown <= 0) { st.phase = "fight"; this.time = 0; this.broadcast("go", { time: FIGHT_TIME }); }
      return;
    }
    if (st.phase !== "fight") return;
    this.time += dt;
    st.timeLeft = Math.max(0, st.timeLeft - dt);
    for (const s of this.sims.values()) this.stepFighter(s, dt);
    if (!this.ended && st.timeLeft <= 0) this.timeUp();
  }

  private stepFighter(s: Sim, dt: number) {
    const fs = s.fs; if (fs.state === "ko") return;
    s.regenDelay = Math.max(0, s.regenDelay - dt); s.regenPause = Math.max(0, s.regenPause - dt); s.burstDelay = Math.max(0, s.burstDelay - dt);
    fs.exhaustT = Math.max(0, fs.exhaustT - dt); s.parryT = Math.max(0, s.parryT - dt);
    s.dashT = Math.max(-1, s.dashT - dt); s.dashRiskT = Math.max(0, s.dashRiskT - dt); s.dashBuffT = Math.max(0, s.dashBuffT - dt);
    s.rageT = Math.max(0, s.rageT - dt);
    if (this.bOn(s, "infStamina")) { fs.stamina = TOT_MAX; fs.burst = BURST_MAX; fs.exhaustT = 0; }   // «Бездонный бак»
    if (s.buffs.has("regen")) {   // «Регенерация»: 7 с без урона по части — лечение
      s.ndH += dt; s.ndB += dt;
      if (s.ndH >= REGEN_T) { s.ndH = 0; if (fs.headHp < HP_MAX) { fs.headHp = Math.min(HP_MAX, fs.headHp + this.bv(s, "regen") * (s.rgH ? REGEN_NEXT : 1)); s.rgH = 1; } }   // первый раз — полностью, дальше — 40%
      if (s.ndB >= REGEN_T) { s.ndB = 0; if (fs.bodyHp < HP_MAX) { fs.bodyHp = Math.min(HP_MAX, fs.bodyHp + this.bv(s, "regen") * (s.rgB ? REGEN_NEXT : 1)); s.rgB = 1; } }
    }
    s.t += dt;
    switch (fs.state) {
      case "punch": {
        const A = s.atk!;
        if (!A.resolved && s.t >= A.wind + A.ext * 0.9) { A.resolved = true; this.resolve(s); if (this.ended || fs.state !== "punch") break; }
        if (s.t >= A.wind + A.ext + A.rec) { fs.state = "idle"; s.t = 0; s.atk = null; }
        break;
      }
      case "hurt": if (s.t >= s.hurtDur) { fs.state = "idle"; s.t = 0; } break;
      case "stun": if (s.t >= s.stunDur) { fs.state = "idle"; s.t = 0; } break;
    }
    // блок ставится мгновенно, но только вне удара
    if (fs.state === "idle" || fs.state === "hurt") fs.guard = fs.guardLock ? "" : fs.wantBlock;
    else fs.guard = "";
    if (fs.guard) { if (fs.guardE <= 0 && !this.bOn(s, "ironGuard")) this.guardBreak(s); }
    else if (s.guardDelay > 0) s.guardDelay -= dt;
    else fs.guardE = Math.min(this.guardMax(s), fs.guardE + (fs.state === "punch" ? 0 : (fs.mx !== 0 || fs.my !== 0) ? REGEN.moving : REGEN.idle) * REGEN_MULT * dt);   // блок восстанавливается как стамина
    if (fs.guardLock && fs.guardE >= GUARD_UNLOCK) fs.guardLock = false;
    // стамина и «взрыв»
    const moving = fs.mx !== 0 || fs.my !== 0;
    let rate = REGEN.idle * REGEN_MULT;
    if (fs.state === "punch") rate = 0;
    else if (fs.guard || fs.wantBlock) rate = REGEN.guard * REGEN_MULT;
    else if (moving) rate = REGEN.moving * REGEN_MULT;
    if (this.bOn(s, "secondWind")) rate *= 1 + this.bv(s, "secondWind") / 100;   // «Второе дыхание»
    if (s.regenDelay <= 0 && s.regenPause <= 0) fs.stamina = Math.min(TOT_MAX, fs.stamina + rate * dt);
    if (s.burstDelay <= 0) fs.burst = Math.min(BURST_MAX, fs.burst + REGEN.burst * REGEN_MULT * dt);
  }

  private guardBreak(s: Sim) {
    const fs = s.fs; fs.guardE = 0; fs.guardLock = true; s.guardDelay = GUARD_BREAK_DELAY;
    fs.state = "stun"; s.t = 0; s.stunDur = GUARD_BREAK_STUN; fs.guard = ""; s.atk = null;
  }

  private damage(fs: FighterState, target: Target, amount: number): boolean {
    if (target === "head") fs.headHp = Math.max(0, fs.headHp - amount); else fs.bodyHp = Math.max(0, fs.bodyHp - amount);
    return fs.headHp <= 0 || fs.bodyHp <= 0;
  }

  /** Момент касания: дистанция → парирование → блок → попадание. Та же логика и числа, что Fighter.resolve() в игре. */
  private resolve(att: Sim) {
    const d = this.opp(att); const A = att.atk; if (!d || !A) return;
    const dfs = d.fs, afs = att.fs; if (dfs.state === "ko") return;
    const pre: [number, number] = [dfs.headHp, dfs.bodyHp];
    const base = { aid: A.id, move: A.move, target: A.target, side: A.side };
    const dist = Math.hypot(dfs.x - afs.x, dfs.z - afs.z);
    if (dist > (RANGE_BY[A.move] || 2.5) + NET_RANGE_TOLERANCE) {
      if (A.sp === "backfist" || A.sp === "spinEl" || A.sp === "dblBack") { att.whiffT = this.time + WHIFF_WINDOW; att.whiffM = A.sp === "dblBack" ? 7 : 6; }
      return this.report(att, d, { ...base, r: "far" });
    }
    // встречный удар: попал в начало или конец чужого удара
    let counter = 1;
    if (dfs.state === "punch" && d.atk) {
      const da = d.atk, tot = da.wind + da.ext + da.rec, isJab = da.move === "jab";
      if (d.t <= CH_EARLY.ms / 1000) counter = isJab ? CH_EARLY.jab : CH_EARLY.mult;
      else if (d.t >= tot - CH_LATE.ms / 1000) counter = isJab ? CH_LATE.jab : CH_LATE.mult;
      else if (d.t < da.wind) counter = d.t / da.wind <= 0.7 ? 1.6 : 1.4;
    }
    let spinM = 1;
    if (dfs.state === "punch" && d.atk && SPIN_SP[d.atk.sp || ""] && d.t < d.atk.wind) { spinM = SPIN_SP[d.atk.sp || ""]; counter = 1; }   // попал, пока он крутится
    const z = pickZone(A.target, A.side);
    const hbm = z === "jaw" ? HB.jaw : (z === "liver" || z === "solar") ? HB.organ : 1;
    const jit = Math.floor(Math.random() * 11) - 5;            // ±5 к базе, как в игре
    let dmg = Math.max(1, A.base + jit) * counter * hbm * (A.lowSt ? 0.85 : 1);
    if (d.whiffT && this.time < d.whiffT) dmg *= d.whiffM;
    dmg *= spinM * A.dashM;
    if (d.dashRiskT > 0) dmg *= DASH.mult;                   // встречный удар по рывку
    const cutSide: "L" | "R" = A.side ? "L" : "R";
    if (A.target === "head") { const nc = cutSide === "L" ? d.cutL : d.cutR; if (nc) dmg *= Math.pow(CUT_DMG, nc); }   // по рассечённой брови ×1,5 за каждую сечку
    if (this.bOn(att, "fastStart")) dmg *= 1 + this.bv(att, "fastStart") / 100;   // баффы урона — как в игре
    if (this.bOn(d, "ironWill")) dmg *= 1 - this.bv(d, "ironWill") / 100;
    if (this.bOn(att, "finisher")) dmg *= 1 + this.bv(att, "finisher") / 100;
    if (this.bOn(att, "desperado")) dmg *= this.bv(att, "desperado");
    let pm = 1; if (A.parry) { pm = PARRY_MULT; dmg *= pm; }
    const need = A.target === "head" ? "high" : "low";

    if (dfs.guard === need && dfs.exhaustT <= 0 && (this.time - d.pressT) <= PARRY_WIN) {
      d.parryT = PARRY_COUNTER;                                // парирование: защитник получает окно контрудара
      afs.state = "hurt"; att.t = 0; att.hurtDur = PARRY_OPEN; att.atk = null;
      return this.report(att, d, { ...base, r: "parry" });
    }
    const iron = this.bOn(d, "ironGuard");
    if (dfs.guard === need && (dfs.exhaustT <= 0 || iron)) {
      const amt = iron ? 0 : Math.max(0.5, dmg * BLOCK_CHIP);   // «Крепость»: блок без урона и без потери прочности
      const dead = amt > 0 ? this.damage(dfs, A.target, amt) : false;
      if (!iron) { this.spend(d, 8 + Math.round(A.base * 0.16)); dfs.guardE -= A.base * 1.1; d.guardDelay = GUARD_DELAY; }
      if (!dead && this.bOn(d, "blockHeal")) {   // «Живой щит»
        const h = this.bv(d, "blockHeal");
        if (A.target === "head") dfs.headHp = Math.min(HP_MAX, dfs.headHp + h); else dfs.bodyHp = Math.min(HP_MAX, dfs.bodyHp + h);
      }
      this.report(att, d, { ...base, r: "block", amt, pre, post: [dfs.headHp, dfs.bodyHp], ko: dead });
      if (dead) return this.knockout(att, d, A.target);
      if (!iron && (dfs.stamina <= 0 || dfs.guardE <= 0)) this.guardBreak(d);
      return;
    }
    if (dfs.guard === need && dfs.exhaustT > 0) dmg *= 1.25;   // блок пробит усталостью
    if (this.bOn(att, "efficient") && A.cost) afs.stamina = Math.min(TOT_MAX, afs.stamina + A.cost * this.bv(att, "efficient") / 100);   // «Экономный удар»
    const dead = this.damage(dfs, A.target, dmg);
    if (A.target === "head") d.ndH = 0; else d.ndB = 0;   // «Регенерация»: отсчёт заново только после чистого удара (блок не сбивает)
    let cut: "L" | "R" | undefined;   // сечка: шанс по виду удара (+«Бритва»), не больше 2 на бровь
    if (A.target === "head" && !dead) {
      const p = cutChance(A.move) * (this.bOn(att, "cutMaster") ? 1 + this.bv(att, "cutMaster") / 100 : 1);
      const nc = cutSide === "L" ? d.cutL : d.cutR;
      if (p > 0 && nc < CUT_MAX && Math.random() < p) { if (cutSide === "L") d.cutL++; else d.cutR++; cut = cutSide; }
    }
    if (z === "liver") { dfs.burst = Math.max(0, dfs.burst - 15); d.regenPause = Math.max(d.regenPause, 1.5); }
    const body = A.target === "body";
    if (body && this.bOn(att, "bodySnatch") && ++att.snN % SNATCH_EVERY === 0) {   // «Удар по дыханию»: каждый 3-й чистый удар в корпус
      dfs.stamina = Math.max(0, dfs.stamina - TOT_MAX * this.bv(att, "bodySnatch") / 100); d.regenDelay = Math.max(d.regenDelay, 0.5);   // без нижнего порога
      if (dfs.stamina <= 0 && dfs.exhaustT <= 0) dfs.exhaustT = EXHAUST_TIME;
    }
    att.inRow = 0; d.inRow++;                                  // пропущенные подряд
    if (d.buffs.has("rage") && d.inRow >= 3) { d.inRow = 0; d.rageT = RAGE_T; }                                   // «Ярость»
    if (d.buffs.has("momentum")) d.momN = d.momN + 1;   // «Разгон»: без предела   // «Разгон»
    let reflect = 0, attDead = false;
    if (body && !dead && d.buffs.has("thorns")) { reflect = dmg * this.bv(d, "thorns") / 100; attDead = this.damage(afs, "body", reflect); }   // «Отражение»: только корпус
    afs.hits++;
    this.report(att, d, { ...base, r: "hit", dmg, c: counter, z, pm, pre, post: [dfs.headHp, dfs.bodyHp], ko: dead, rf: reflect || undefined, cut });
    if (dead) return this.knockout(att, d, A.target);
    if (attDead) { afs.state = "ko"; att.atk = null; this.finish(d.fs.sessionId, "tko"); return; }
    dfs.state = "hurt"; d.t = 0; d.hurtDur = 0.3 + Math.min(0.3, dmg * 0.005); d.atk = null;
  }

  /** Результат удара: атакующему — «r» (как netResult в игре), защитнику — «rin». */
  private report(att: Sim, def: Sim, m: any) {
    att.client.send("r", m);
    def.client.send("rin", m);
  }

  private knockout(att: Sim, def: Sim, target: Target) {
    def.fs.state = "ko"; def.atk = null;
    this.finish(att.fs.sessionId, target === "head" ? "ko" : "tko");
  }

  /** Время вышло: больше здоровья → победа по очкам; поровну — по точности; иначе ничья. */
  private timeUp() {
    const [a, b] = [...this.sims.values()];
    const pa = (a.fs.headHp + a.fs.bodyHp) / (2 * HP_MAX), pb = (b.fs.headHp + b.fs.bodyHp) / (2 * HP_MAX);
    let winner = "", how = "draw";
    if (Math.abs(pa - pb) >= 0.0005) { winner = pa > pb ? a.fs.sessionId : b.fs.sessionId; how = "pts"; }
    else if (a.fs.hits !== b.fs.hits) { winner = a.fs.hits > b.fs.hits ? a.fs.sessionId : b.fs.sessionId; how = "acc"; }
    this.broadcast("tu", { hp: { [a.fs.sessionId]: [a.fs.headHp, a.fs.bodyHp], [b.fs.sessionId]: [b.fs.headHp, b.fs.bodyHp] } });
    this.finish(winner, how);
  }

  /** Конец боя: награды считаются и записываются в Supabase только здесь, на сервере. */
  private async finish(winner: string, how: string) {
    if (this.ended) return;
    this.ended = true;
    this.state.phase = "ended"; this.state.winner = winner; this.state.how = how;
    const ko = how === "ko" || how === "tko" || how === "dc";
    const res: Record<string, RewardOut> = {};
    await Promise.all([...this.sims.values()].map(async (s) => {
      const result = !winner ? "draw" : winner === s.fs.sessionId ? "win" : "loss";
      const k = result === "win" ? ko : false;
      try {
        res[s.fs.sessionId] = s.verified && s.userId ? await applyResult(s.userId, result, k, s.profile) : rankedReward(s.profile, result, k);
      } catch (e) {
        console.error("[boxing] запись результата", e);
        res[s.fs.sessionId] = rankedReward(s.profile, result, k);
      }
    }));
    const all = [...this.sims.values()];
    const w = all.find(s => s.fs.sessionId === winner), l = all.find(s => s.fs.sessionId !== winner);
    recordMatch(this.roomId, how, winner && w && w.verified ? w.userId : null, winner && l && l.verified ? l.userId : null,
      !winner ? all.filter(s => s.verified).map(s => s.userId) : []).catch(() => {});
    this.broadcast("end", { winner, how, res, saved: all.some(s => s.verified) });
    console.log(`[boxing] ${this.roomId}: ${how}, победитель ${winner ? this.state.players.get(winner)?.nickname : "—"}`);
    this.clock.setTimeout(() => this.disconnect(), 6000);
  }
}
