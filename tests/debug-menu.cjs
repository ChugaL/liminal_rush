"use strict";
const assert = require("assert"), fs = require("fs");
const main = fs.readFileSync("src/13_main.js", "utf8"), screen = fs.readFileSync("src/17_screens.js", "utf8");
assert.match(main, /debug:\s*\(\)\s*=>\s*debugMenu\(\)/);
assert.match(screen, /SCREENS\.debug\s*=\s*\{/);
for (const cmd of ["godOn", "godAllOn", "spawnOff", "hold", "release", "clear", "kill", "spawn", "skip", "wave", "boss", "bosshp", "cycle", "shop", "shopend", "tape", "tapeforce", "coins", "kit", "hurt", "down", "downall", "bleed", "results", "aim", "yaw"]) {
  assert.match(screen, new RegExp('case "' + cmd + '"'));
}
assert.match(screen, /SERVER DEBUG OFF/);
console.log("PASS debug menu wiring");
