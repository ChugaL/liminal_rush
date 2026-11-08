const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function client(overrides = {}) {
  const sent = [], statuses = [];
  const context = vm.createContext({
    setStatus: (...args) => statuses.push(args),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/14_net.js"), "utf8"), context);
  context.ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)) };
  vm.runInContext('Object.assign(NET, {on:true, room:{}, host:true, state:"lobby", ws})', context);
  context.overrides = overrides;
  vm.runInContext("Object.assign(NET, overrides)", context);
  return { sent, statuses, run: (code) => vm.runInContext(code, context) };
}

for (const on of [true, false]) {
  test(`host requests cheats ${on} without changing authoritative state`, () => {
    const c = client({ debug: !on });
    assert.match(c.run(`netCheats(${on})`), /Запрос отправлен/);
    assert.deepEqual(c.sent, [{ t: "cheats", on }]);
    assert.equal(c.run("NET.debug"), !on);
  });
}

for (const [name, overrides, message] of [
  ["disconnected", { on: false }, /создайте комнату/],
  ["no room", { room: null }, /создайте комнату/],
  ["guest", { host: false }, /Только хост/],
  ["running", { state: "run" }, /только в лобби/],
  ["reconnecting", { state: "reconnecting" }, /только в лобби/],
  ["closed socket", { ws: null }, /Нет соединения/],
  ["closing socket", { ws: { readyState: 2 } }, /Нет соединения/],
]) {
  test(`${name} cannot send a toggle`, () => {
    const c = client(overrides);
    assert.throws(() => c.run("netCheats(true)"), message);
    assert.deepEqual(c.sent, []);
  });
}

for (const value of ["undefined", "null", "1", "0", '"true"', "{}", "[]"]) {
  test(`invalid toggle ${value} fails explicitly`, () => {
    const c = client();
    assert.throws(() => c.run(`netCheats(${value})`), /G.cheats/);
    assert.deepEqual(c.sent, []);
  });
}

for (const code of ["cheats_host", "cheats_lobby", "cheats_value"]) {
  test(`${code} rejection is localized and keeps the room connected`, () => {
    const c = client();
    c.run(`netMsg({t:"err", code:"${code}", msg:"fallback"})`);
    assert.notEqual(c.run("NET.err"), "fallback");
    assert.equal(c.run("NET.on"), true);
    assert.equal(c.statuses.length, 1);
    assert.equal(c.statuses[0][1], true);
  });
}
