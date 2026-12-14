const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const read = (name) => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const LANGS = ["en", "ru"];

function client(overrides = {}, lang = "en") {
  const sent = [], statuses = [];
  const context = vm.createContext({
    setStatus: (...args) => statuses.push(args),
  });
  vm.runInContext(read("00_lang.js") + "\n" + read("14_net.js"), context);
  context.ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)) };
  vm.runInContext(`langSync(${JSON.stringify(lang)}); Object.assign(NET, {on:true, room:{}, host:true, state:"lobby", ws})`, context);
  context.overrides = overrides;
  vm.runInContext("Object.assign(NET, overrides)", context);
  return { sent, statuses, run: (code) => vm.runInContext(code, context) };
}

// the thrown message, so every check works in both languages
function thrown(c, code) { try { c.run(code); return null; } catch (e) { return e.message; } }

for (const lang of LANGS) {
  for (const on of [true, false]) {
    test(`[${lang}] host requests cheats ${on} without changing authoritative state`, () => {
      const c = client({ debug: !on }, lang);
      assert.equal(c.run(`netCheats(${on})`), c.run("LOC.msg.api.sent"));
      assert.deepEqual(c.sent, [{ t: "cheats", on }]);
      assert.equal(c.run("NET.debug"), !on);
    });
  }

  for (const [name, overrides, message] of [
    ["disconnected", { on: false }, "noRoom"],
    ["no room", { room: null }, "noRoom"],
    ["guest", { host: false }, "hostOnly"],
    ["running", { state: "run" }, "lobbyOnly"],
    ["reconnecting", { state: "reconnecting" }, "lobbyOnly"],
    ["closed socket", { ws: null }, "noConn"],
    ["closing socket", { ws: { readyState: 2 } }, "noConn"],
  ]) {
    test(`[${lang}] ${name} cannot send a toggle`, () => {
      const c = client(overrides, lang);
      assert.equal(thrown(c, "netCheats(true)"), c.run("LOC.msg.api." + message));
      assert.deepEqual(c.sent, []);
    });
  }

  for (const value of ["undefined", "null", "1", "0", '"true"', "{}", "[]"]) {
    test(`[${lang}] invalid toggle ${value} fails explicitly`, () => {
      const c = client({}, lang);
      assert.equal(thrown(c, `netCheats(${value})`), c.run("LOC.msg.api.useBool"));
      assert.deepEqual(c.sent, []);
    });
  }

  for (const code of ["cheats_host", "cheats_lobby", "cheats_value"]) {
    test(`[${lang}] ${code} rejection is localized and keeps the room connected`, () => {
      const c = client({}, lang);
      c.run(`netMsg({t:"err", code:"${code}", msg:"fallback"})`);
      assert.equal(c.run("NET.err"), c.run(`LOC.msg.err.${code}`));
      assert.notEqual(c.run("NET.err"), "fallback");
      assert.equal(c.run("NET.on"), true);
      assert.equal(c.statuses.length, 1);
      assert.equal(c.statuses[0][1], true);
    });
  }
}
