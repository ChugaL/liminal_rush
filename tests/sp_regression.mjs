import { chromium } from '/vercel/sandbox/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const logs = []; page.on('console', (m) => { if (m.type() !== 'log') logs.push(m.type() + ': ' + m.text().slice(0, 300)); }); page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + (e.stack||'').slice(0,500)));
await page.goto('file:///data/liminal_rush/index.html?test'); await page.waitForTimeout(1200);
let evErr = 0; const ev = (c) => page.evaluate(c).catch((e) => { evErr++; return 'ERR ' + e.message.slice(0, 400); });
const shot = (n) => page.screenshot({ path: `/data/liminal_rush/shots/${n}.png` });
await ev('G.start(); G.god(true); G.noSpawn(true); G.clear(); G.step(0.3)');
const plan = process.argv[2] || 'levels';
if (plan === 'levels') {
  for (const ti of [0, 1, 2, 3, 4, 5]) { await ev(`G.setLevel(${ti}); G.clear(); G.S.banner=null; G.spawn(3, 9); G.step(3.0)`); await ev('G.fire(true); G.step(0.12); G.fire(false)'); await shot('L' + ti); console.log(ti, await ev('JSON.stringify(G.info())')); }
}
if (plan === 'wave') {
  await ev('G.setLevel(3); G.clear(); G.wave(); G.step(1.8)'); await shot('W1'); console.log(await ev('JSON.stringify(G.info())'));
  await ev('G.step(1.3)'); await shot('W2'); await ev('G.step(0.15)'); await shot('W3'); console.log(await ev('JSON.stringify(G.info())'));
  await ev('G.step(0.6); G.spawn(2,7); G.look(G.P.yaw, 0.35); G.step(1.5)'); await shot('W4'); console.log(await ev('JSON.stringify(G.info())'));
  await ev('G.look(G.P.yaw+2, -0.1); G.step(1.0)'); await shot('W5');
}
if (plan === 'boss') {
  await ev('G.setLevel(0); G.clear(); G.boss(); G.step(2.0)'); await shot('B1'); console.log(await ev('JSON.stringify(G.info())'));
  await ev('G.step(1.5)'); await shot('B2'); console.log(await ev('JSON.stringify(G.info())'));
  await ev('G.P.x=28; G.P.z=40; G.look(0, 0.45); G.step(3.5)'); await shot('B3'); console.log(await ev('JSON.stringify(G.info())'));
  for (let i = 0; i < 6; i++) { await ev('G.look(Math.atan2(-(G.S.boss.x-G.P.x), -(G.S.boss.z-G.P.z)), 0.42); G.step(1.0)'); await shot('B4_' + i); console.log(await ev('JSON.stringify(G.info())')); }
  await ev('G.S.boss.hp = 50; G.fire(true); G.step(0.4); G.fire(false); G.step(0.8)'); await shot('B5'); await ev('G.step(1.2)'); await shot('B6'); console.log(await ev('JSON.stringify(G.info())'));
}
console.log('LOGS:\n' + logs.slice(0, 20).join('\n'));
const bad = logs.filter((l) => !/WebGL|GPU stall|Automatic fallback|swiftshader|AudioContext/i.test(l));
console.log((bad.length || evErr ? 'FAIL' : 'PASS') + ' sp_regression ' + plan + ': no page errors / failed calls (' + bad.length + ' / ' + evErr + ')');
await browser.close();
