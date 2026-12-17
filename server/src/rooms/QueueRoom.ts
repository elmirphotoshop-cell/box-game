import { Room, Client, matchMaker } from "@colyseus/core";
import { randomUUID } from "node:crypto";
import { LEAGUES, leagueOf, SKIN_IDS, sanitizeKit } from "../game/combat";
import { supa, verifyUser, loadProfile, ProfileSnap } from "../supabase";

/**
 * Очередь поиска соперника.
 * Любая лига и любые фисты: пара собирается сразу, как только в очереди есть двое.
 * Если ждут больше двух — каждому подбирается ближайший по фистам.
 * (Клиент сам даёт бота, если живого соперника нет 7–12 секунд.)
 */

interface Entry {
  client: Client; userId: string; verified: boolean; profile: ProfileSnap;
  nickname: string; trophies: number; li: number; skin: string; look: string; joinedAt: number; matched: boolean;
  buffs: string[]; blv: Record<string, number>;
}
interface QueueAuth { userId: string; verified: boolean; profile: ProfileSnap | null; }

const str = (v: unknown, max: number, def: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : def);

export class QueueRoom extends Room {
  maxClients = 5000;
  private entries = new Map<string, Entry>();

  onCreate() {
    this.clock.setInterval(() => { this.pair().catch(e => console.error("[queue] pair", e)); }, 1000);
    this.onMessage("cancel", (client) => client.leave());
  }

  /** Если сервер подключён к Supabase — пускаем только с настоящим токеном игрока, фисты берём из базы. */
  async onAuth(_client: Client, options: any): Promise<QueueAuth> {
    if (supa()) {
      const u = await verifyUser(options && options.token);
      if (!u) throw new Error("Войди в аккаунт, чтобы играть по сети");
      return { userId: u.id, verified: true, profile: await loadProfile(u.id) };
    }
    return { userId: str(options && options.userId, 64, ""), verified: false, profile: null };   // локальная отладка без Supabase
  }

  onJoin(client: Client, options: any) {
    const auth = client.auth as QueueAuth;
    const claimedTr = Math.max(0, Math.min(99999, Math.floor(Number(options && options.trophies) || 0)));
    const prof: ProfileSnap = auth.profile || { trophies: claimedTr, best: claimedTr, streak: 0, leagueSeen: leagueOf(claimedTr), nickname: "", skin: "custom" };
    const skin = SKIN_IDS.includes(options && options.equippedSkin) ? options.equippedSkin : "custom";
    let look = "{}";
    try { const l = options && options.look; if (l && typeof l === "object") { const s = JSON.stringify(l); if (s.length < 4000) look = s; } } catch { /* пустой вид */ }
    const kit = sanitizeKit(options && options.kit, options && options.blv, auth.profile ? auth.profile.buffs : null, auth.profile ? auth.profile.blv : null);   // баффы набора: только купленные, уровни не выше прокачанных
    const e: Entry = {
      client, userId: auth.userId, verified: auth.verified, profile: prof,
      nickname: str(options && options.nickname, 16, prof.nickname || "Боксёр"),
      trophies: prof.trophies, li: leagueOf(prof.trophies), skin, look, joinedAt: Date.now(), matched: false,
      buffs: kit.buffs, blv: kit.blv,
    };
    this.entries.set(client.sessionId, e);
    client.send("status", { league: LEAGUES[e.li].n, trophies: e.trophies, range: "any", wait: 0 });
  }

  onLeave(client: Client) { this.entries.delete(client.sessionId); }

  private async pair() {
    const now = Date.now();
    const list = [...this.entries.values()].filter(e => !e.matched).sort((a, b) => a.joinedAt - b.joinedAt);
    for (const a of list) {
      if (a.matched) continue;
      let best: Entry | null = null, bestScore = Infinity;
      for (const b of list) {
        if (b === a || b.matched) continue;
        if (a.userId && a.userId === b.userId) continue;                 // сам с собой (две вкладки) — нет
        const score = Math.abs(a.trophies - b.trophies);                  // любой соперник подходит, ближайший по фистам — лучше
        if (score < bestScore) { best = b; bestScore = score; }
      }
      if (best) await this.match(a, best);
    }
    for (const e of this.entries.values()) if (!e.matched) {
      const wait = Math.floor((now - e.joinedAt) / 1000);
      e.client.send("status", { league: LEAGUES[e.li].n, trophies: e.trophies, wait, range: "any" });
    }
  }

  private async match(a: Entry, b: Entry) {
    a.matched = b.matched = true;
    try {
      const tickets = [randomUUID(), randomUUID()];
      const room = await matchMaker.createRoom("boxing", { tickets });
      const pack = (e: Entry, ticket: string) => ({
        ticket, userId: e.userId, verified: e.verified, profile: e.profile,
        nickname: e.nickname, trophies: e.trophies, league: LEAGUES[e.li].n, skin: e.skin, look: e.look, buffs: e.buffs, blv: e.blv,
      });
      const ra = await matchMaker.reserveSeatFor(room, pack(a, tickets[0]));
      const rb = await matchMaker.reserveSeatFor(room, pack(b, tickets[1]));
      a.client.send("match", ra);
      b.client.send("match", rb);
      console.log(`[queue] пара: ${a.nickname} (${a.trophies}) × ${b.nickname} (${b.trophies}) → ${room.roomId}`);
    } catch (e) {
      console.error("[queue] не удалось создать бой", e);
      a.matched = b.matched = false;
    }
  }
}
