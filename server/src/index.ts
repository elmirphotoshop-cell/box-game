import "dotenv/config";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { QueueRoom } from "./rooms/QueueRoom";
import { BoxingRoom } from "./rooms/BoxingRoom";
import { supa } from "./supabase";

/**
 * FIST FIGHT CLUB — сервер сетевого боя 1 на 1.
 *  queue  — очередь поиска соперника по трофейным лигам
 *  boxing — авторитарный бой: вся математика ударов, блока, стамины и нокаута считается здесь
 */
const port = Number(process.env.PORT || 2567);

const server = new Server({
  transport: new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3 }),
  greet: false,
});

server.define("queue", QueueRoom);
server.define("boxing", BoxingRoom);

server.listen(port).then(() => {
  console.log(`[fist-fight-club] сервер слушает порт ${port}`);
  if (!supa()) console.warn("[fist-fight-club] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY не заданы — результаты боёв не сохраняются (режим отладки)");
});
