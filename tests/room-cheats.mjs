// Real WebSocket regression for host-controlled cheats on a normal server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import { createBot } from "./botlib.mjs";

const reservation = net.createServer();
reservation.listen(0, "127.0.0.1");
await once(reservation, "listening");
const port = reservation.address().port;
await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
const server = spawn(process.execPath, ["server.js"], {
  cwd: new URL("..", import.meta.url), windowsHide: true,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", LR_DEBUG: "0", LR_QUIET: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });
const bots = [];
let checks = 0;
const check = (value, expected, message) => { assert.equal(value, expected, message); checks++; };

async function connect(name, hello) {
  const bot = await createBot(`ws://127.0.0.1:${port}/ws`, name, { brain: "idle" });
  bots.push(bot);
  bot.send({ ...hello, name });
  await bot.wait((b) => b.room);
  return bot;
}
async function deny(bot, message, code) {
  bot.lastErr = null;
  bot.send(message);
  await bot.wait((b) => b.lastErr);
  check(bot.lastErr.code, code, "explicit rejection of " + JSON.stringify(message));
}
async function toggle(host, on, members) {
  host.send({ t: "cheats", on });
  await Promise.all(members.map((bot) => bot.wait((b) => !!b.room.debug === on)));
  for (const bot of members) check(!!bot.room.debug, on, bot.name + " receives cheat state");
}
async function start(host, members) {
  for (const bot of members) bot.kf = null;
  host.send({ t: "start" });
  await Promise.all(members.map((bot) => bot.wait((b) => b.kf && b.room.st === "run")));
}
async function lobby(host, members) {
  host.send({ t: "lobby" });
  await Promise.all(members.map((bot) => bot.wait((b) => b.room.st === "lobby")));
}

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server startup timeout: " + output)), 10000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error("Server exit " + code + ": " + output)); });
    server.stdout.on("data", () => {
      if (output.includes("on http://localhost:")) { clearTimeout(timer); resolve(); }
    });
  });
  const host = await connect("HOST", { t: "create" });
  const guest = await connect("GUEST", { t: "join", code: host.room.code });
  const other = await connect("OTHER", { t: "create" });
  check(!!host.room.debug, false, "normal server rooms start without cheats");
  await deny(guest, { t: "cheats", on: true }, "cheats_host");
  for (const on of [1, "true", null, undefined]) {
    await deny(host, { t: "cheats", on }, "cheats_value");
  }
  await toggle(host, true, [host, guest]);
  check(!!other.room.debug, false, "enabling cheats does not affect another room");
  const late = await connect("LATE", { t: "join", code: host.room.code });
  check(!!late.room.debug, true, "late join receives enabled cheats");
  const token = late.token;
  late.drop();
  await guest.wait((b) => b.room.pl.some((p) => p.id === late.id && !p.cn));
  const resumed = await connect("RESUMED", { t: "resume", code: host.room.code, token });
  check(resumed.id, late.id, "resume retains player identity");
  check(!!resumed.room.debug, true, "resume receives current cheat state");
  await deny(guest, { t: "cheats", on: false }, "cheats_host");
  check(!!host.room.debug, true, "guest cannot disable host-enabled cheats");
  await toggle(host, false, [host, guest, resumed]);
  await start(host, [host, guest, resumed]);
  guest.dbg("coins", { v: 777 });
  const firstSnapshot = guest.snapN;
  await guest.wait((b) => b.snapN > firstSnapshot + 2);
  check(guest.coins, 0, "debug packets cannot grant coins when room cheats are disabled");
  await deny(host, { t: "cheats", on: true }, "cheats_lobby");
  check(!!host.room.debug, false, "host cannot enable cheats during a run");
  await lobby(host, [host, guest, resumed]);
  await toggle(host, true, [host, guest, resumed]);
  host.send({ t: "leave" });
  await guest.wait((b) => b.room.host === b.id);
  check(!!guest.room.debug, true, "host migration preserves room setting");
  await toggle(guest, false, [guest, resumed]);
  await toggle(guest, true, [guest, resumed]);
  await start(guest, [guest, resumed]);
  resumed.dbg("coins", { v: 777 });
  await resumed.wait((b) => b.coins === 777);
  check(resumed.coins, 777, "non-host can use debug commands after host enables room cheats");
  await deny(guest, { t: "cheats", on: false }, "cheats_lobby");
  check(!!guest.room.debug, true, "host cannot disable cheats during a run");
  await start(other, [other]);
  other.dbg("coins", { v: 999 });
  const otherSnapshot = other.snapN;
  await other.wait((b) => b.snapN > otherSnapshot + 2);
  check(other.coins, 0, "other room debug commands remain blocked");
  for (const bot of bots) assert.deepEqual(bot.errors, [], bot.name + " protocol errors");
  console.log(`PASS room cheats: ${checks} checks (host rights, validation, lobby-only, isolation, resume, migration, debug gating)`);
} finally {
  for (const bot of bots) bot.drop();
  if (server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await stopped; }
}
