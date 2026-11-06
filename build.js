// LIMINAL//RUSH build: src/*.js (sorted) + index.src.html -> index.html
// Usage: node build.js   (same output as python3 build.py)
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
function build(quiet) {
  const dir = __dirname, srcDir = path.join(dir, "src");
  const files = fs.readdirSync(srcDir).filter(f => f.endsWith(".js")).sort();
  const js = "(function(){\n\"use strict\";\n" + files.map(f => fs.readFileSync(path.join(srcDir, f), "utf8")).join("\n") + "\n})();\n";
  const tpl = fs.readFileSync(path.join(dir, "index.src.html"), "utf8");
  const i = tpl.indexOf("/*__GAME__*/");
  if (i < 0) throw new Error("index.src.html: marker /*__GAME__*/ not found");
  const stamp = crypto.createHash("sha1").update(js + tpl).digest("hex").slice(0, 10);
  const html = (tpl.slice(0, i) + js + tpl.slice(i + "/*__GAME__*/".length)).replace(/__BUILD__/g, stamp);
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
  if (!quiet) console.log("built", Buffer.byteLength(html, "utf8"), "bytes from", files.length, "files");
  return html;
}
module.exports = { build };
if (require.main === module) build();
