import { Schema, MapSchema, type } from "@colyseus/schema";

/**
 * Состояние одного бойца. Координаты — в «общем» мире сервера:
 * игрок слота 0 видит мир как есть, игрок слота 1 — повёрнутым на 180° (x и z с минусом),
 * поэтому каждый у себя на экране стоит на своей стороне ринга лицом к сопернику.
 */
export class FighterState extends Schema {
  @type("string") sessionId: string = "";
  @type("number") slot: number = 0;
  @type("string") nickname: string = "Боксёр";
  @type("number") trophies: number = 0;
  @type("string") league: string = "БРОНЗА";
  @type("string") skin: string = "custom";      // надетый скин: custom | nerd | glutton | santa | cop | rapper | boss | skeleton
  @type("string") look: string = "{}";          // полный внешний вид (JSON) — соперник видит точную кастомизацию
  @type("boolean") connected: boolean = true;

  @type("number") x: number = 0;
  @type("number") z: number = 0;
  @type("number") vx: number = 0;
  @type("number") vz: number = 0;
  @type("number") mx: number = 0;               // ввод джойстика (для анимации шагов у соперника)
  @type("number") my: number = 0;
  @type("string") guard: string = "";           // "" | "high" | "low" — стоящий блок
  @type("string") wantBlock: string = "";       // какой блок игрок держит на кнопке
  @type("string") state: string = "idle";       // idle | punch | hurt | stun | ko

  @type("number") headHp: number = 1000;
  @type("number") bodyHp: number = 1000;
  @type("number") stamina: number = 100;
  @type("number") burst: number = 40;
  @type("number") guardE: number = 100;
  @type("boolean") guardLock: boolean = false;
  @type("number") exhaustT: number = 0;
  @type("number") hits: number = 0;
}

export class BoxingState extends Schema {
  @type("string") phase: string = "waiting";    // waiting | countdown | fight | ended
  @type("number") countdown: number = 0;
  @type("number") timeLeft: number = 180;
  @type({ map: FighterState }) players = new MapSchema<FighterState>();
  @type("string") winner: string = "";          // sessionId победителя ("" — ничья)
  @type("string") how: string = "";             // ko | tko | pts | acc | draw | dc
}
