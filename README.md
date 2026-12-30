# LIMINAL//RUSH

**Current version: 2.4.0.** Latest changes are in [CHANGELOG.md](CHANGELOG.md).

A browser retro shooter in PS1 and Backrooms style. Single-player is a single `index.html` file with no engine, assets, or internet. Graphics, textures, and music are generated procedurally (WebGL2 + Web Audio).

**v2:** PvE co-op for up to 5 players added. The server is authoritative, written in Node.js and WebSocket. Solo still works without a server.

**v3:** all interfaces redesigned in PS1 / CRT / VHS style (pixel font, VHS cassette OSD, scanlines, noise, beveled frames, navigation sounds). New **LOST TAPE** mechanic added (solo and co-op).

**v4:** character appearance customization (suit, highlight color, head), new low-poly player model, redesigned look of three enemy types, adaptive zone music. Protocol — 4.

**v1.3:** personal coins and a retro **SHOP** (lobby, countdown before zone change, results/defeat/death screen) with two items per run — **NEON RAIL** and **STATIC GRENADE**; co-op balance for 3–5 players (less enemy HP/damage and BONE ARCHON HP, revive 2 s, blood loss 30 s); dark zones became slightly brighter. Protocol — 5.

**v1.4:** the shop became a separate run zone — **LEVEL SHOP** (roughly every 5 zone changes, 30 seconds, night supermarket). Coins are active only within a single run. All interactions are by looking and pressing **E**: goods, LOST TAPE (no more auto-pickup), reviving an ally (hold E, as before). New goods — ARMOR VEST, SECOND WIND, ALMOND WATER; NEON RAILGUN buffed. Shop strings moved to `src/00_lang.js`. Protocol — 6.

**v1.4.1:** fixes — shop in co-op, menu centering, storm walls, collision and camera in the boss fight, fish and sharks, cars on the wave, and minor placement bugs. Details in [CHANGELOG.md](CHANGELOG.md).

**v2.4:** interface switched to **English by default**; **Russian** stays second and is enabled in **SETTINGS → LANGUAGE** (saved in `lr_settings`). All interface strings are collected in one table `src/00_lang.js` (`LOC_EN` / `LOC_RU`), including HUD, shop, briefing, debug menu, touch buttons, and network messages. The link `?lang=ru` or `?lang=en` opens the game in the chosen language right away.

**v1.5:** **BAZOOKA** in LEVEL SHOP (1 in the shop + 6 in reserve, refill +12, key 4, flying rockets with area explosion, co-op sync). **Permanent progression:** after a lost run — pick 1 upgrade out of 3 random ones (8 options total, each +4%, cap 10 levels). In co-op difficulty resets after a wipe, as in a new run. Sound no longer gets stuck after a long opened/backgrounded tab. Protocol — 7.

---

## Quick Start

### Building from source
This folder holds the sources (`src/*.js`, `index.src.html`); the ready `index.html` is a build artifact. After copying this folder:
```bash
npm install          # the only dependency is ws
npm start            # builds index.html and starts the server at http://localhost:8080
```
Build only: `npm run build` (or `node build.js`, or `python3 build.py`). `node server.js` also builds `index.html` if it is missing.

### Solo (no server)
1. Open `index.html` in desktop Chrome, Edge, or Firefox (WebGL2 required).
2. Select **SOLO PLAY** (Russian interface: **ОДИНОЧНАЯ ИГРА**): arrow keys + Enter or mouse.

### Co-op
```bash
npm install          # installs the single dependency — ws
node server.js       # http://localhost:8080  (WebSocket: ws://localhost:8080/ws)
```
1. Open `http://localhost:8080`, select **CREATE ROOM** (Russian: **СОЗДАТЬ КОМНАТУ**), enter a callsign (Latin, Cyrillic, digits, `_`, `-`) and press **CREATE** (Russian: **СОЗДАТЬ**). The lobby shows the room code, e.g. `K7QX2`, and a **LINK** (Russian: **ССЫЛКА**) button that copies the invite `?room=K7QX2`.
2. Friends open the same address (or the link), choose **JOIN ROOM** (Russian: **ПОДКЛЮЧИТЬСЯ**), enter the code, and press **JOIN** (Russian: **ВОЙТИ**).
3. Everyone presses **READY** (Russian: **ГОТОВ**). The run starts automatically when everyone is ready. The host can start earlier with the **START** (Russian: **СТАРТ**) button.

**Testing on one computer:** open 2–5 tabs or windows at `http://localhost:8080`. Create a room in one and join by code in the others. Click a window to enable sound.

**If `index.html` is opened as a file (`file://`):** on the create or join screen, enter the server address in the "SERVER" field, e.g. `localhost:8080` or `192.168.1.20:8080`.

### Local network (LAN)
1. Run `node server.js` on one computer. By default the server listens on `0.0.0.0:8080`.
2. Find its IP: `ipconfig` (Windows) or `ip a` / `ifconfig` (Linux/macOS), e.g. `192.168.1.20`.
3. Others open `http://192.168.1.20:8080`. If it doesn't connect, allow port 8080 in the firewall.

### Server port and options
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP and WebSocket port (`PORT=9000 node server.js`) |
| `HOST` | `0.0.0.0` | Interface; `127.0.0.1` — local only |
| `LR_DEBUG=1` | off | Debug commands (needed by automated tests) |
| `LR_LAG`, `LR_JITTER` | 0 | Artificial delay and jitter in ms (network code testing) |
| `LR_QUIET=1` | off | No room logs |

`GET /stats` returns JSON with rooms, players, ticks, memory, and errors. Handy for monitoring.
`GET /version` returns the hash of the current build (`index.html`). The server serves the client with `Cache-Control: no-store`; once a minute the client checks `/version` and reloads itself with `?v=<hash>` if the server already has a newer build (only in the menu/lobby, not during a run). After the first update, a one-time Ctrl+F5 may still be needed on an old cached client.

### Room with debug commands (cheats)

Create a room the usual way. While in the lobby, open **F12 → Console** and run:

```js
G.cheats(true)  // enable cheats in your room
```

Only the **current host, and only before the run starts**, can toggle the mode. Guests cannot change it even with a direct network request. The setting applies only to this room; other lobbies on the same VPS are unaffected. The lobby shows **"CHEATS ENABLED"** (Russian: «ЧИТЫ ВКЛЮЧЕНЫ»); after server confirmation `G.net.NET.debug` returns `true`.

```js
G.cheats(false) // disable cheats while in the lobby
```

No SSH access or `LR_DEBUG` variable is needed to toggle. After updating the code on the VPS, restart the server once and refresh the game page. The setting survives reconnects and the room returning to the lobby; when host is transferred, the new host gets the toggle right. A new room on a normal server is created with cheats disabled.

`LR_DEBUG=1` is kept for automated tests: it sets cheats on by default in new rooms. The host can still disable them for their room via `G.cheats(false)`.

After the run starts, press **F2** to open **DEBUG / CHEATS** (Russian: **DEBUG / ЧИТЫ**), available to all players in a room with cheats enabled. Pressing **F2** again, **Esc**, or the "BACK" (Russian: «ВЕРНУТЬСЯ») button closes the menu. The mouse is freed to pick buttons and recaptured when returning to the game. In solo the menu pauses the game; in co-op the world keeps running. Calling `G.debug()` in the console opens the same menu. With cheats off, the server blocks debug commands and menu buttons are unavailable.

The commands are split into 8 tabs: **DIAG** (summary, debug overlay in HUD), **LEVEL** (skip scene, zone, wave, shop, hold scene, tape), **PLAYER** (invincibility, +100 coins, weapon and item set, damage, DOWNED, faster bleeding, RUSH), **ENEMIES** (spawn, disable spawn, clear), **BOSS** (Archon, Cassette Man, HP 50% / 5%, next Cassette Man phase, results screen), **RENDER** (weapon model, frame counter), **SOUND** (music and effects off for this session only, sting test), **NETWORK** (connection summary, disconnect to test reconnection). Tabs switch with mouse, touch, or keys **1–8**; toggles show state ": ON / : OFF" (in co-op — server state). Scene commands need a calm scene: during a zone change, wave, boss spawn, shop, results, or defeat they are unavailable, and "SKIP" finishes the current scene at the nearest safe boundary. If a tab doesn't fit, switch pages with the "PAGE" (Russian: «СТР.») buttons, mouse wheel, or **PageUp / PageDown / Home / End**; the back button always stays at the bottom. Without cheats enabled the menu changes nothing in the normal game. In the main menu/lobby commands are unavailable until the run starts. If needed, you can use the browser developer console (F12 → Console):

**HOLD SCENE** holds the current scene, including freezing the remaining shop time; **RELEASE SCENE** resumes the countdown. **SPAWN OFF** blocks normal spawns, Archon minion summons, and mob restoration by Cassette Man rewind. The manual spawn command stays available.

```js
G.net.dbg("god", { on: true });   // invincibility for the current player
G.net.dbg("coins", { v: 999 });   // set 999 coins for the current player
G.net.dbg("god", { on: false });  // disable invincibility
```

`G.net.dbg(...)` commands apply only during a run. `G.cheats(true/false)` toggles the room setting only in the lobby.

During the Cassette Man's **"DON'T MOVE"** attack the panel shows charging, the active check with remaining time, and movement state. Confirmed damage is marked with a separate flash; turning the camera does not count as movement. When the boss is changed via debug, the previous laser sounds stop.

### Over the internet
- **Port forwarding:** open TCP 8080 on the router and give friends `http://<external-IP>:8080`.
- **VPS + nginx (recommended, HTTPS/WSS):** run the server on `127.0.0.1:8080` (via pm2 or systemd) and proxy with WebSocket upgrade:
```nginx
server {
    listen 443 ssl http2;
    server_name rush.example.com;
    ssl_certificate     /etc/letsencrypt/live/rush.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/rush.example.com/privkey.pem;

    location / {                       # the client itself (index.html)
        proxy_pass http://127.0.0.1:8080;
    }
    location /ws {                     # WebSocket
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 3600s;      # long sessions
        proxy_send_timeout 3600s;
    }
}
```
If the page is opened over `https://`, the client connects via `wss://<same host>/ws` automatically.
- **Tunnels** (cloudflared, ngrok, etc.) also work if they support WebSocket. Forward port 8080.

---

## Controls
| Key | Action |
|---|---|
| WASD | move and strafe |
| Mouse / LMB | look / fire (can hold) |
| Space | jump, underwater — ascend |
| Shift / C / Ctrl | slide (jumping out of a slide keeps momentum) |
| 1 / 2 / 3 / 4 / 5 | pistol / **SHOTGUN** / **NEON RAILGUN** / **RPG** / **MACHINE GUN** (everything except the pistol is bought in the shop) |
| Q / mouse wheel | previous weapon / next–previous among owned ones |
| **G** | throw a **static grenade** (if bought) |
| **E** | look at a good in LEVEL SHOP — buy; look at LOST TAPE — pick up |
| R | reload |
| **E (hold 2 s)** | revive a downed ally (takes priority over buying and the tape) |
| **V** | with a full bar — activate **RUSH** |
| **Middle mouse button** | ping in the world |
| **Tab** | scoreboard |
| **Enter** | on the results or defeat screen — "ready" (host — "continue now") |
| Esc / P | pause in solo; in co-op — menu over the game, world does not stop |
| **F2** | open / close DEBUG menu; in co-op cheats depend on the room setting (`G.cheats`, or `LR_DEBUG=1` on the server) |

In menus: **↑↓ / W S** — select, **←→** — change value, **Enter / Space** — confirm, **Esc / Backspace** — back, **Tab** — next field, **Ctrl+V** — paste code or address. Mouse also works (click, wheel).

### Phone (Android / iOS)
Touch mode turns on automatically on a coarse-pointer device; force it with `?touch`, disable with `?notouch`. The game expects landscape: in portrait it shows "ROTATE YOUR PHONE" (Russian: «ПОВЕРНИТЕ ТЕЛЕФОН»); in solo the game pauses, in co-op the world continues.

- **Left stick** — movement (8 directions), **right side of screen** — look. The **FIRE** button is held; sliding a finger over it also turns the camera — you can aim and shoot with one finger.
- Buttons: **JUMP**, **SLIDE**, **E**, **R**, **WEAP**, **GREN**, **RUSH**, **AUTO**, **II** (pause). Extra buttons are hidden: **GREN** — only with grenades, **WEAP** — when there is a second weapon, **R** — when the magazine is not full and there is reserve ammo, **E** — only at a target/downed ally, **RUSH** — only in co-op and only with a full bar.
- **AUTO** — auto-aim and auto-fire: in **AUTO** mode the camera is pulled toward the nearest target in the cone, and the weapon fires by itself. Settings → **AUTO-AIM**: OFF / ASSIST / AUTO. Manual look drag overrides the assist for 0.4 s so you can aim by hand.
- The HUD is raised above the thumbs; on narrow screens settings and controls scroll with **▲/▼** buttons.
- **Settings → AUTO-AIM / TOUCH SENSITIVITY / BUTTON SIZE / BLOOM / AUTO-QUALITY / LIGHT GRAPHICS / SHOW FPS/GPU / FULLSCREEN.** On first launch on a phone the 3D resolution is 180p; if FPS drops below 24, AUTO-QUALITY lowers it to 120p, then 60p, and turns off BLOOM. **LIGHT GRAPHICS** is on by default: the scene renders directly into a small canvas and the HUD is drawn on a separate 2D layer without CRT/VHS/bloom and without the full composite; enabling BLOOM turns light graphics off automatically. Settings let you restore 60/120/180/240/360 and enable BLOOM. If WebGL runs without hardware acceleration, a red message with the software renderer name appears at startup; **SHOW FPS/GPU** adds an FPS, resolution, and GPU line to the HUD.
- Nickname and room code are entered with the on-screen keyboard; **Enter/Go** submits the form. For co-op open `http://<computer-IP>:8080/` on the phone in the same network.
- On iPhone, Safari has no Fullscreen API for pages and no orientation lock: fullscreen is via "Add to Home Screen" (PWA) or the browser itself; keyboard and rotation work through the normal viewport.

---

## Briefing (v2.3)

Main menu → **BRIEFING** (Russian: **ИНСТРУКТАЖ**): 8 short sections — goal and loop, controls (finger layout on touch), health/damage/death, weapons and ammo, shop, tokens and upgrades, enemies (how to recognize each attack wind-up), tape/co-op/RUSH. Prices and numbers come from `BALANCE` and `LOC`, so the text never drifts from balance. ←/→ (A/D, PgUp/PgDn) or digits 1–8 — section; ↑/↓ or wheel — scroll a long section in a small window (touch: ▲/▼ buttons); Esc or "BACK" — to menu.

## Interface (v3)
All UI is drawn into a separate low-resolution canvas (virtual 320–480 px wide) and scaled by an integer factor without smoothing, then passed through the shared CRT/VHS shader: scanlines, chromatic shift, noise, tracking bands, slight line jitter. The palette is limited: yellow, dirty green, amber, red, gray.

- **Languages:** English by default, Russian — **SETTINGS → LANGUAGE** row (ENGLISH / РУССКИЙ); switching applies immediately and is saved in `lr_settings.lang`. Link parameter `?lang=en` / `?lang=ru` sets the language for one launch (handy for screenshots and automated tests). Texts of both languages live in `src/00_lang.js`; in the Russian interface the labels below are given in Russian.
- **Screens:** main menu, create room, join by code, lobby (1–5 players), settings, controls, pause, "connection info", co-op results/defeat, solo death screen, permanent upgrade pick after defeat. All are styled like a VCR on-screen menu: `▶ PLAY` / `● REC` / `▮▮ PAUSE` / `■ STOP`, timecode, `CH 03`, date, key hints at the bottom.
- **Layout:** every block reserves its own rectangle, world labels avoid occupied places, all lines fit into safe margins (6 px). Only one message is shown in the center at a time, with the highest priority (DOWNED > death/spectating > connection lost > SHIFT countdown > warning > tape > zone banner). On small windows, long lists (settings, controls) scroll with a counter `▼ MORE 1–8/12` (Russian: `▼ ЕЩЁ 1–8/12`).
- **Solo HUD:** top-left REC and score, combo; top-right timecode, kills, and tape signal indicator; bottom pixel HP bar, SHIFT indicator with beat marks, ammo and weapon.
- **Co-op HUD:** ally cards (color, name, HP segments, weapon, DOWNED with timer, "NO SIGNAL", "SPECTATING"), team score, RUSH bar with `[V]` hint, connection quality indicator (4 bars instead of exact ping). **Room code and exact ping are not shown in the HUD** — only in pause → "Connection info" (code hidden until "SHOW CODE" is pressed) and in the debug overlay.
- **Labels are never cut off:** long item/tape hints, feed messages, shop card lines, and the bottom-screen hint wrap to the next line (first at " · ", without a hanging last word), and the panel grows to fit the whole text; in a narrow window an item shows its short name (RAILGUN, TAPE). Ally names in the card fit in full (12 characters), the weapon icon goes on the second line.
- **Event feed:** short messages with an icon and color (`☠ BOB DOWNED`, `ALICE ✚ BOB`, `JOIN: ЖЕНЯ`), identical messages within 3.5 s collapse, and you don't get duplicate messages about yourself.
- **UI sound:** a separate bus — move clicks, confirm, back, toggle, character input, error, screen open.

### Settings (main menu → SETTINGS or pause → SETTINGS)
Saved automatically in `localStorage` (`lr_settings`). **Interface language** (ENGLISH / РУССКИЙ, English by default), field of view, sensitivity, music, sound effects, **low HP alarm**, **ambient stingers** (moving the slider plays a sample), **3D resolution** (PS1 pixels), **interface size** (auto / large / small), **CRT scanlines**, **color shift**, **VHS interference**, camera shake, invert mouse Y, **network debug** (overlay with ping/snapshots/traffic, off by default; in co-op the second line is frame time avg/max, tick rate, snapshots/s, prediction corrections, snapshot gaps/duplicates). Defaults are in `SETTINGS` (`src/07_render.js`): music 0.6, sounds 0.85, alarm 0.6, stingers 0.7.

### F11 hint
When a player enters a game session (solo start, first connection to a room — lobby, join by code, or joining a run in progress), after ~0.65 s a VHS plate `PRESS F11 / ВКЛЮЧИТЕ ПОЛНОЭКРАННЫЙ РЕЖИМ` appears in a free strip of the screen: CRT opening with noise, text typing, blinking pixel key, scanlines, tracking band. It is drawn on the UI canvas (no HTML), and its position is chosen so it doesn't overlap the HUD/menu/crosshair (passes `uiCheck`). It is shown **once per browser session** (`sessionStorage`, key `lr_f11`), only to the connecting player, and never if the window is already fullscreen; it does not switch to fullscreen by itself. It closes on F11, Enter, Esc, or click — those keypresses are "eaten" (don't pause, don't shoot), while F11 still works in the browser; after 9.5 s it disappears on its own. Code — `src/20_f11.js`.

### Sound
- Music is quieter than before (music bus ×0.36 instead of ×0.55, default volume 0.6 instead of 0.7, ≈ −5 dB); the MUSIC slider works as before.
- Final limiter (−2 dB) after all buses — total sound does not clip.
- Tape: continuous tracking hum + beep; closer — more frequent, higher, louder (double beep up close), with stereo pan and slight distance falloff. The hint bus comes after the compressor, so shooting doesn't "duck" it.
- Pickup — a VCR click (thump + latches + rattle), heard by all players. Tape-stop and `▶ PLAY` (key click + rewind + motor spin-up) sound on the exact frame when enemies visually freeze/unfreeze: in co-op this is determined by the render clock `CR.rt` that interpolates enemies. While frozen, music is ducked (×0.3) and filtered.
- Two new procedural sounds with their own sliders: **low HP alarm** (soft heartbeat + VHS whine, turns on below 25 HP, off above 30, more frequent at lower HP; silent if the player is dead/downed/spectating or the game is paused) and **ambient stingers** (a light "shift" on a normal zone change and surfacing; a strong "danger" one on the tidal wave and ceiling collapse before the boss).
- Code: `src/06_audio.js` (`tapeTrack/tapeBeep/tapeGrab/tapeStop/tapePlay/tapeFx`, `lowHp`, `sting`, limiter, `meter()`), game binding — `src/19_tape.js` (`sndFrame`).

- **Adaptive music (v4).** It is one song at 140 BPM, each zone has its own arrangement (`ARR` in `src/06_audio.js`): backrooms — calm phonk with lamp hum, parking — drift phonk with 808 glides, office — synthwave with arpeggios, arcade — chiptune arpeggios and lead, pool — soft hats, "wet" echo and drops, market — electric piano stabs, underwater — half-time, sonar, and dark filter, boss — everything together with rolls and lead, victory — after the boss. The song doesn't restart: only part weights, filter, reverb, and echo change. Crossfade lasts 2 bars, for underwater and boss — 1 bar. The change starts on a bar boundary. Before SHIFT a break fill, riser, and crash sound on the first beat of the new zone. The boss rage layer turns on at the nearest beat. In co-op the switch moment is computed from the server step, so everyone gets the same arrangement on the same beat. After a frame hitch the music catches up to the grid without restarting. Zone loudness is leveled: RMS spread is about 3 dB.
- **Long backgrounded tab (v1.5).** The music scheduler drops missed steps instead of trying to play the whole backlog at once — after returning to the tab the sound no longer stutters or gets stuck. Code — `tick()` in `src/06_audio.js`.

---

## Character (v4)
**Main menu → CHARACTER** (Russian: **ПЕРСОНАЖ**) or the **CHARACTER** button in the lobby. On the left is a model preview: it rotates (you can spin it with the mouse), with a choice of pose (IDLE / RUN / FIRE / SLIDE / SWIM / DOWNED), weapon, and background zone. On the right are three rows:
- **SUIT** — 8 muted colors in the PS1 palette (HAZMAT, OLIVE, RUST, NIGHT, BONE, GRAPHITE, BURGUNDY, SEA);
- **HIGHLIGHT** — 7 neon colors shared with player colors in co-op;
- **HEAD** — HELMET / HOOD / GAS MASK.

There is also "RANDOM" and "DONE". The choice is saved in `localStorage` (`lr_look`) and sent when creating or joining a room.
- **Uniqueness in the room.** Each player has their own highlight color. If the desired color is taken, the server gives the nearest free one by perception (OKLab, `lookAssign` in `src/00_config.js`) and sends `{t:"lk"}`. The player sees "HIGHLIGHT … TAKEN → …", and in the lobby taken colors are skipped when choosing. The highlight is unique, so a room never has two identical players. A player without a saved choice gets free suit and highlight colors; heads go round-robin.
- **Where it can be changed.** Appearance can be changed before the match and in the lobby (message `{t:"look"}`). During the run it is locked.
- **Where it is visible.** Model (suit, highlight, visor), third-person weapon, sleeves and cuffs on first-person arms, ally cards in the HUD, icons in the lobby and scoreboard, marks and pointers in the world.

### Player model
New low-poly model — about 46 boxes (budget — 60): helmet/hood/gas mask with visor, shoulders, chest rig with highlight strips, belt, knee pads, boots. Hands hold the weapon via IK. Poses: running, shooting with recoil, sliding, swimming, crawling in DOWNED with a beacon. The model is visible in a normal zone, underwater, on the wave, and under fire. Code — `src/22_look.js` (`drawPlayerModel`, preview, `lookIcon`, screen `SCREENS.look`).

### Enemies
The look is redesigned; `KINDS` parameters (HP, speed, damage, hitboxes) and network code are unchanged.
- **Stalker** — hunched, two eyes, bone claws, twitches. Raises one arm before striking.
- **Runner** — low, elongated snout and a single slit eye, glowing spines on the back, legs bent backward. Crouches before lunging.
- **Brute** — massive shoulders, bone mask with four eyes, plates. Raises both arms before striking; its ground slam sends out a shockwave.

New types (v2.2) appear as difficulty grows, each with its own per-level cap and counterplay:
- **MANNEQUIN** (62 HP, from difficulty 1.55, up to 3, 4 ◉) — freezes while at least one player looks at it (37° cone, line of sight, up to 34 m) and creeps when you turn away. Closer than 14 m it creaks and strikes after a 0.5 s wind-up. The railgun kills it in one hit; in co-op one player holds it with their gaze while another shoots.
- **GLITCH** (26 HP, from difficulty 1.35, up to 4, 3 ◉) — charges a jump for 0.45 s (takes double damage meanwhile) and teleports 3.2–5.5 m closer to the player, but no closer than 2.4 m. A static grenade, slow, and the tape disrupt the charge.
- **SPLITTER** (90 HP, from difficulty 2, up to 3, 4 ◉) — on death splits into two **SHARDS**; if killed by an explosion (RPG), it bursts entirely.
- **SHARD** (14 HP, 1 ◉) — fast and weak, born only from a SPLITTER; medkits drop from it less often (×0.35).

Each type has its own scream. In dark zones (parking, arcade) the body glows slightly and eyes have a halo, so enemies read well in all 7 zones and in flooding.

---

## New mechanic: "LOST TAPE"
Sometimes (45% chance) 1.6–3.6 s after a normal zone starts (not flooded, not during a wave or boss) a VHS tape appears on the floor — at a reachable point 8–19 m along the path from the player. It is revealed by a **tracking beep** that quickens as you get closer, a beam above the tape, and a **signal bar** at the top right.

Since v1.4 the tape isn't picked up on the run: you must come within 2.6 m, look at it — the tape highlights with a ring, "[E] LOST TAPE — PLAY" appears — and press **E**. In co-op this is the message `{t:"use", k:"tape", i}`, and the server checks the distance. Whoever picked up the tape (+15 coins) "pauses the recording": **all regular enemies freeze for 3 s** (movement, attacks, and spawns), and the picker gets **+150 points**. The screen switches into VHS pause mode: OSD `▮▮ PAUSE 2.9`, jitter and bands, tape-stop sound, ducked music, and in the center `▮▮ PAUSE · TAPE: NAME · ENEMIES FROZEN`. Then `▶ PLAY` sounds and everything resumes. The boss and already flying projectiles do not freeze. An uncollected tape disappears on zone change.

- **Solo:** logic in `src/19_tape.js` (the freeze timer doesn't run while paused).
- **Co-op:** the server (`server/sim.js`, `tapeSched/tapeSpawn/updateTape`) decides where and when a tape appears, who picked it up, and freezes enemies itself. Clients receive events `tp` (appeared), `tg` (picked up, until what time frozen), `tx` (disappeared); the state is part of the keyframe, so a reconnecting player sees the current freeze.
- **Sound and sync:** see "Sound" above; in co-op the start/end of the freeze is counted by the render clock (`tapeFreezeLeft`), so sound, VHS pause, and frozen enemies match frame-for-frame.
- **Parameters:** `BALANCE.tape` in `src/00_config.js` (`chance`, `delay`, `minDist`, `maxDist`, `radius`, `freeze`, `score`).

---

## LEVEL SHOP and coins (v1.4)
**Where and when.** The shop is now a separate run zone (`THEMES[8]`, generator `GEN.shop`), not a menu. It is no longer in the main menu, lobby, pause, or death/results/defeat screens. The shop replaces a normal zone change: first time on the 5th change, then every 4–6 changes (`BALANCE.shop.first/every`). It never lands in place of a wave or boss: if the turn falls on them, the shop takes the next normal change. The SHIFT indicator shows "SHOP" in advance with a cash register icon.

**Entry — a safe boundary.** On the change all enemies, projectiles, grenades, medkits, and the tape disappear; there are no spawns or attacks. In solo the player appears at the entrance; in co-op everyone lines up at the entrance at 1.3 m spacing (`shopSpawnPos`). Downed and dead players return (60 HP). A two-tone door chime and door noise play, then the register; a VHS flash, a ~2.8 s card "▶ REC · LEVEL: SHOP" with an atmosphere line. At the top is a timer "SHOP · 0:30" with a bar (if in a narrow window the word doesn't fit between score and time, a register icon and a large "0:30" remain). The last 5 s tick, and at 10 s "SHOP CLOSING SOON" appears. After 30 s (280 music steps) the run continues in the next zone. In co-op it's simultaneous for everyone: the server drives the timer (`sp` field in snapshot and keyframe).

**How it looks.** A small night supermarket 18×14 m: checkered floor, warm lamps (some flicker or are off), shelves with goods, fridges with milk, boxes, a freezer chest, carts, a checkout with a cash register, CRT, and bell. A neon sign "SHOP", an "EXIT" sign, posters. Six counters with product models, hanging "NAME / PRICE" signs, and price tags. The PS1/VHS style is kept. Music — the calm `shop` theme, crossfading by bars on entry and exit.

**Buying.** Walk up to a counter (up to 2.6 m) and look at it. The counter highlights with a frame, `[E] NAME — PRICE` and a description line appear under the crosshair (price is red if you lack coins; "MAX" if already at maximum). **E** — buy: register sound, sparks, "BOUGHT: …". On refusal a red line appears in the feed: "NOT ENOUGH COINS", "ALREADY MAXIMUM", "MOVE CLOSER", or "SHOP CLOSED". The hint sits in the slot under the crosshair and doesn't overlap the rest of the HUD.

**Co-op.** Everyone has their own balance. The same item can be bought by everyone — stock is infinite. A purchase is sent as `{t:"buy", s: slot}`. The server checks that the shop is open, the player is alive and standing at the counter, the maximum isn't exceeded, and there are enough coins. The buyer gets a personal reply `{e:"buy", ok, k, why, c}`, the others — `{e:"bt"}`: feed shows "NAME BOUGHT: …" and a quiet register sound at the counter.

**Soda machine and DISCOUNT (v2.1).** At the shop entrance stands a Soviet soda machine. The syrup of the day is visible by the color of the highlight and strip on the machine and is written in the feed on entry. The glass is the cheapest item (25 ◉): a small bonus to one stat for 3 passed zones, after which "SODA GONE FLAT" (a glass icon in the HUD shows how many zones remain). Each visit, one counter gets a **−20% DISCOUNT** (red stripes on the counter, a note in the hint, and a line in the feed); the machine is never discounted. Neither the syrup nor the discounted counter repeats the previous visit. In co-op both are chosen by the server; buying from the machine is the same `{t:"buy", s: 7}` with distance, coin, and "SODA STILL ACTIVE" checks. Soda and discount exist only within a run and are not saved.

**Coins (◉)** are active only within one run; nothing is stored in `localStorage`. Earned for: zone change (and entering the shop) +8, killing STALKER/RUNNER +2, BRUTE +5, assist +1, LOST TAPE +15, BONE ARCHON +40. Zones alone give enough for 40 ◉ by the first shop — at least one item (the cheapest costs 30). Coins reset along with all items on solo death, co-op death by blood loss (that player only), team wipe, return to lobby or menu, and in a new run. Beating BONE ARCHON doesn't end the run: coins and items carry over to the next cycle. In co-op only the server counts coins (`cn` field).

| Item | Price | Gives | Maximum | Effect |
|---|---|---|---|---|
| **NEON RAILGUN** (key 3) | 70 ◉ | 4 charges + 8 reserve | reserve 16 | see below |
| **ARMOR VEST** | 45 ◉ | +50 armor | 100 | absorbs half of each hit until armor runs out |
| **SECOND WIND** | 65 ◉ | 1 | 1 | once saves from a lethal hit (in co-op — from DOWNED): 40 HP and 1.5 s invulnerability |
| **STATIC GRENADES ×3** (key G) | 35 ◉ | 3 | 6 | 5 m radius discharge: 150 damage at center, 75 at the edge, and ×0.45 slow for 2.5 s; 75 damage to the boss (×0.5), before upgrades |
| **ALMOND WATER** | 30 ◉ | 1 bottle | 2 | drinks itself when HP is below 35: +40 HP |
| **RPG** (key 4) | 80 ◉ | 1 in shop + 6 reserve | reserve 18 | refill +12 reserve; rocket flies straight and explodes by area; disappears when both magazine and reserve are empty |
| **SODA** (machine at entrance) | 25 ◉ | 1 glass | 1 | syrup changes every visit: TARRAGON — fire rate +15%, DUCHESS — speed +12%, CHERRY — damage +12%, CREAM SODA — damage taken −17%; lasts 3 passed zones, a second glass isn't sold while the first is active |
| **SHOTGUN** (key 2) | 45 ◉ | 24 shells: 6 loaded + 18 reserve | reserve 96 | repeat purchase +24 shells (4 magazines); reloading uses the reserve |
| **MACHINE GUN** (key 5) | 60 ◉ | 120 rounds: 30 loaded + 90 reserve | reserve 180 | repeat purchase +60 reserve; damage 20, shot every 0.08 s, reload 1.7 s; damage falls off between 16–30 m to ×0.6 |

**NEON RAILGUN (buffed).** Charge 0.42 s (was 0.6), beam 250 damage (was 210), 0.3 m thick, pierces up to 10 enemies on the line (was 6), headshot ×1.5. Against BONE ARCHON ×0.35 (was ×0.6), the boss stops the beam. In the shop 4 charges plus reserve, reload R — 1.6 s. The weapon disappears when both magazine and reserve are empty. Visuals: thick beam 0.5 s, double particle spiral, light along the beam, blue flash at the shooter, sparks on every pierced enemy, charge hum and shot. In co-op the server counts damage (`resolveRail`), others see the beam and charge glow.

**RPG.** Direct hit deals 450 damage (×2.5), nearby targets get up to 270 area damage (×1.5) falling off toward the edge of a 4.5 m radius. The direct target doesn't take splash damage again. Bosses keep the ×0.6 multiplier: 270 direct, up to 162 splash, before upgrades. Rocket flies at 24 m/s, lives 4.5 s, stops on walls, enemies, and the boss; the explosion doesn't hurt allies and doesn't go through walls. First purchase: 1 rocket loaded + 6 reserve; repeat: +12 reserve (max 18). Reload R — 2.1 s. An empty weapon disappears. In co-op the server simulates flight and damage.

At the start of a run only the pistol is available. The shotgun is bought at a separate counter and kept with remaining ammo until the end of the run; ammo isn't refilled on zone change.

**Shop interactives.** Aim at the bell at the checkout or the office CRT and press **E**. The bell replies with strange messages; a series of rings unlocks an extra line; the TV switches VHS channels. These are cosmetic easter eggs with no rewards and no effect on other players.

**HUD.** Top right "◉ N", flashes when coins are added. Above the HP bar — item row: armor (bar and number), water bottles, second-wind icon. Shotgun, railgun, and RPG show ammo reserve; next to it is the grenade counter.

**Debug (in a room with cheats enabled):** `{t:"dbg", cmd:"shop"}` — next change will be the shop (`now:1` — change immediately), `shopend` — close the shop, `coins {v}`, `items {k, n}`, `tape {d, grab}`, `bleed {p}`. Solo (test API): `G.shop.force(true)`, `G.shop.exit()`, `G.coins.set(n)`, `G.give(k)`, `G.hurt(n)`, `G.up()`, `G.upOpen()`.

Parameters — `BALANCE.coins`, `BALANCE.shop`, `BALANCE.items`, `BALANCE.shopSlots` in `src/00_config.js`, `WEAPONS[2]`/`WEAPONS[3]` in `src/08_player.js`, and `UPGRADE_*` in `src/00_config.js`.

**Localization.** Before v2.4 strings lived directly in screens. Now the whole UI reads the live `LOC` table from `src/00_lang.js`: two complete tables `LOC_EN` and `LOC_RU` with the same structure, and the language switch in settings applies on the same frame. New strings are added only there (both languages); the build and tests won't let you forget the second language.

---

## Permanent progression: upgrade tokens (v2.2)

Upgrades are bought with **upgrade tokens ◆**. A token is a LEVEL SHOP item (counter "UPGRADE TOKEN", **40 ◉**, 32 ◉ with discount). Tokens are never given for free: death, wipe, restart, or returning to lobby don't award them.

| Upgrade | Effect per level |
|---|---|
| DAMAGE | +4% damage with all weapons |
| SPEED | +4% movement speed |
| TOUGHNESS | incoming damage divided by 1.04 (≈ −3.85%) |
| FIRE RATE | +4% fire rate |
| REGENERATION | +4% HP recovery |
| JUMP | +4% initial jump velocity |
| LUCK | +4% medkit drop chance |
| MEDICINE | +4% medkit healing |

- **Level price:** 1 + ⌊current level / 4⌋ ◆ — levels 1–4 cost 1 ◆, 5–8 cost 2 ◆, 9–10 cost 3 ◆ (18 ◆ per stat, 144 ◆ for all eight).
- Cap — **10 levels** per stat (max +40% to damage/speed/fire rate, damage taken by the player drops by at most about 29%).
- **Purchase limits:** one token per player per shop visit (checked by the server in co-op, refusal "ONE TOKEN PER VISIT"), at most `TOKEN_MAX` = 99 ◆ in the profile (refusal "ALREADY MAXIMUM" before coins are spent). Coins are deducted and the token added in one operation; repeat presses and reopening the menu don't duplicate it.
- **Storage:** tokens and levels live in localStorage `lr_prog` = `{v:1, tok, up}` and survive restarts. Corrupted and invalid values are cleaned (`progClean`). The old `lr_upgrades` key is not read or modified: old saves don't break, and free levels from them are not carried over.
- **After death:** the "UPGRADES" screen opens by itself only if you have tokens; otherwise the results screen appears right away. From the results screen you can open it with the "UPGRADES · ◆ n" button. Each stat shows level n/10 and a state: "UPGRADE ◆ n", "NEED ◆ n" (how many short) or "MAX". Unspent tokens are kept.
- **HUD bottom-left:** "◆ n TOKEN(S)" and lines only for purchased levels (zero stats are hidden).
- In co-op levels are sent in hello/resume and with message `{t:"up"}`; the server applies them to damage, speed, toughness, rate, regeneration, jump, luck, and healing. The profile is stored on the client — trust the client, for friendly rooms, not competitive play.
- Parameters: `UPGRADE_STEP`, `UPGRADE_MAX`, `UPGRADE_KEYS`, `TOKEN_MAX`, `upCost`, `upClean`, `upMul` and `BALANCE.items.token` in `src/00_config.js`; profile — `progRead`/`progWrite`/`progMut`/`progAddToken` and screen — `upOpen`/`pickUpgrade` in `src/12_game.js`; screen — `SCREENS.upgrade` in `src/17_screens.js`; HUD — `hudUpgrades` in `src/18_hud.js`.

---

## Co-op: what is implemented

**Lobby.** Menu SOLO PLAY / CREATE ROOM / JOIN ROOM. Room code — 5 characters without lookalikes. Up to 5 players per room; the sixth gets "ROOM FULL". Names and highlight colors are unique: a duplicate name gets a suffix, and a taken color is replaced by the nearest free one (see "Character"). The CHARACTER button opens appearance setup right from the lobby. The lobby shows readiness, host, everyone's connection quality (bars), and overall connection state. A link like `?room=CODE` fills in the code automatically.

**Host and reconnecting.** If the host leaves, the next connected player becomes host. On connection loss the client tries to reconnect for 15 seconds: screen shows "NO SIGNAL · RECONNECTING N S". Player state (body, HP, weapons, stats) is preserved, and after reconnecting they return to the same run. After a tab reload the main menu shows a "RESUME: CODE" item. Someone who joins mid-run spectates allies (LMB — next) and spawns at the nearest zone change.

**Zone changes.** The server schedules it N steps ahead. All clients get the seed and safe points (keeps) near each player and build the same level. Matching is verified by a grid hash; on mismatch the server sends the grid in full. Before the change a 3-2-1 countdown with beepers plays. Enemy spawns stop. Every player is safely moved to a free cell nearby. Weapons and stats are kept. Wave, flooding, surfacing, ceiling collapse, and lightning are synced for everyone.

**Tidal wave.** One wave in world coordinates: direction is fixed in the world (solo — from where the player was looking when the wave was announced; co-op — a hash of the server step when the wave started, so all clients, including mid-run joiners, get the same wave). The front is uneven, curved, almost ceiling-high, crosses the whole level in the same 32 steps; behind it stays chest-deep water, in front — a thin layer. Water is a grid in "wave space" (frequent rows at the front) with a PS1 shader: sum of sines, faceted normals, vertices snapped to pixels, curling crest with foam, pixel caustics and lamp glints, wall foam (level occupancy texture), circles and trails from players. Flooded walls and floor get an underwater tint and caustics; those passed by the wave darken with moisture. When the crest passes through the camera, a water film rolls across the screen from the wave side and drains down; on impact the water rises, and then it's as before: a flooded zone. Timings (32 steps, impact, 0.32 s, zone 6) are unchanged. Code — `src/21_water.js`.

**Synced music.** The step grid is tied to server time (`t0` + clock sync via ping). All players have the same beat, and zone changes land on the beat.

**Scaling.** Enemy health, count, and damage, boss health, spawn rate, and summoned enemy count depend on the number of players in the run (table below).

**Enemies.** Spawn at a safe spot: no closer than 11 m, out of players' view, at a reachable point. Targets are distributed among players instead of everyone chasing one. Enemies ignore downed players. Stuck protection: teleport along the flow field. Enemy death with voxel scatter is seen by everyone.

**DOWNED and revive.** At 0 HP a player goes down: crawls slowly, can't shoot, has 30 s until death by blood loss. A beacon above them, a marker with a timer in the HUD. An ally holds **E** for 2 s nearby to revive them with 35% HP and 2.5 s invulnerability (revive sound and effect). If everyone is down — **TEAM WIPED**: defeat screen, voting, and cycle restart. Anyone who bleeds out spectates the team and returns on the next zone change.

**Team RUSH.** Shared 0–100 bar, grows from kills, assists, revives, streaks, and boss damage. When full, anyone presses **V**. For 8 s the whole team gets +15% fire rate and +10% speed, enemies slow by 20%. Neon CRT pulse and frame turn on, and a layer is added to the music (1/16 hats, octave arpeggio, stabs).

**Combat.** Ammo and medkits are personal. No friendly fire. Hits are confirmed by the server, which has up to 350 ms lag compensation (enemy rewind). The client shows its own shot instantly; others' shots appear as tracers from the shooter's position.

**HUD.** See "Interface (v3)": personal score and combo, team score, timecode, RUSH bar, connection quality indicator, up to 4 ally cards, event feed, world pings and edge-of-screen pointers, ally names above heads. Tab opens the scoreboard (KILLS / ASSISTS / BOSS / REVIVES / DOWN / SCORE / connection).

**BONE ARCHON.** The boss is fully server-driven: target selection, telegraphs (laser charge with target lock, volley warning), lasers, fireballs, slam with shockwave, summoning. At 50% HP it enrages. After victory a results screen shows a table: kills, assists, boss damage, revives, downs, score, max combo. Then voting, and the next cycle is harder: boss HP +50% per cycle, enemies faster.

**Remote players** — low-poly models with the chosen appearance (see "Player model"). Walking, sliding, swimming, downed crawling, weapons, muzzle flash, and invulnerability are animated.

---

## Network architecture
```
 browser (index.html)                          node server.js
 ┌──────────────────────────┐   WS /ws    ┌──────────────────────────────────┐
 │ 14_net.js  connection,   │ ──commands──▶│ Room: lobby, READY, host, grace  │
 │   clock, lobby, reconnect│  60 Hz,     │ Run (server/sim.js), tick 30 Hz:  │
 │ 15_coop.js prediction,   │  batched    │  players, enemies, boss, shots,   │
 │   reconciliation, interp,│  at 30 Hz   │  waves/zones, DOWNED, RUSH, score │
 │   events, HUD            │◀─snapshots──│ server/shared.js — same code      │
 └──────────────────────────┘  15 Hz +    │  for movement/weapons/levels      │
                               events     │  from src/                        │
                                          └──────────────────────────────────┘
```
- **Authoritative server.** The client sends only intentions: key bits, yaw and pitch with a command number. Positions, hits, damage, HP, enemies, and the boss are computed on the server. A command budget protects against speed-hacking. There are rate and message size limits and validation of all fields.
- **Shared code.** `server/shared.js` loads `src/00_config.js`, `05_levels.js`, `08_player.js`, and others in a VM. Server and client run the same `moveCore`/`netStep` and level generator, so prediction matches the server bit-for-bit.
- **Prediction and reconciliation.** The client applies its commands immediately. The server sends `ack` and its state; the client adopts it and replays unconfirmed commands. Residual error is smoothed out by a camera offset.
- **Smoothness (protocol 3).** Your own camera is drawn with interpolation between the last two 60 Hz prediction steps (previously the position changed in steps at 60 Hz/144 Hz and jerked on correction); reconciliation shifts the previous point too. Enemies, the boss, and the tape event are drawn by the client on a monotonic render clock `CR.rt` with smooth speed adjustment (±8%) toward `server time − delay`; the delay is adaptive: p90 snapshot age + snapshot interval + 12 ms (60–450 ms). Snapshots carry the ideal tick time (`snapT`) and number (`k`) — server timer jitter no longer leaks into interpolation, and gaps/duplicates are counted. Other players are interpolated by the counter of server-applied commands (`cc`, 60 commands/s) with their own smooth timeline, not by snapshot arrival time. Client clock offset adjusts smoothly (≤2% of real time), without jumps.
- **Reliable events** (`ev`) go over WebSocket (TCP, order guaranteed): enemy spawn and death, shots, damage, down and revive, zone changes, boss attacks, results, votes.
- **Delta compression.** Only changed enemies are sent (positions in cm, angles in mrad). Every 15 snapshots a scoreboard arrives. Full state (keyframe) arrives on join, restart, and reconnect. Traffic is about 5–10 KB/s per client.
- **Protocol version:** `NET_PROTO` in `src/00_config.js` (currently 9). In protocol 9, fields `w[23]`/`w[24]` carry shotgun ownership and its ammo reserve. In protocol 6 the shop became a zone: change types `shop`/`shopx`, field `sp` in snapshot and keyframe, messages `{t:"buy", s}` and `{t:"use", k:"tape", i}`, events `buy`/`bt`/`it`/`bo`; coins are no longer sent in create/join (only `cn` during a run); `w` fields 16–19 are railgun reserve, water, armor, second wind. In protocol 5 coins were added (`coins` in create/join and room state, event `cn`, snapshot field `cn`), messages `buy`/`shop`, shop state `so`, inventory `lo`, input bits `W2`/`GREN`/`WN`/`WPV`, grenades in keyframe and events `gn`/`gx`. A client with a different version gets a clear error. In protocol 4 the `look` field was added to create/join, message `{t:"look"}` (lobby only), notification `{t:"lk"}` about color replacement, and player fields `c/b/v` in room state.

---

## Balance
All coefficients are collected in one **`BALANCE` object in `src/00_config.js`**. Network parameters — in `NETCFG` there too. After editing run `python3 build.py` and restart the server: it reads the same file.

Since v1.3 scaling by player count is diminishing: the second player adds a full step, each next one less (k = p − 1).

| Players | Enemy HP ×(1+0.45·min(k,1)+0.36·max(0,k−1)) | Enemy count +floor(0.75·k) | Enemy damage ×(1+0.15·min(k,1)+0.11·max(0,k−1)) | Boss HP ×(1+0.6·k) | Boss HP, cycle 1 (v1.2) |
|---|---|---|---|---|---|
| 1 | 1.00 | +0 | 1.00 | 1.00 | 3800 (4000) |
| 2 | 1.45 | +0 | 1.15 | 1.60 | 6080 (6600) |
| 3 | 1.81 (1.90) | +1 | 1.26 (1.30) | 2.20 | 8360 (9200) |
| 4 | 2.17 (2.35) | +2 | 1.37 (1.45) | 2.80 | 10640 (11800) |
| 5 | 2.53 (2.80) | +3 | 1.48 (1.60) | 3.40 | 12920 (14400) |

Additionally: spawn rate ×(1+0.15·(p−1)), boss summon +floor(0.5·(p−1)), boss HP +50% per completed cycle. RUSH: 100 points, 8 s, fire ×1.15, run ×1.1, enemies ×0.8. DOWNED: 30 s (was 25), revive 2 s (was 3), 35% HP, 2.5 s invulnerability. Railgun and grenade are noticeably weaker against the boss (see "Coins and shop"), so you can't "cheese" the boss with purchases — you need a coordinated team. The table is printed by `node tests/balance.mjs`.

**v1.3 fixes.**
- **Shotgun:** spread 0.085 rad (was 0.072), 10 pellets spread over the whole cone ("sunflower": uniformly by area, with a small random shift, vertical ×0.8) — no longer hit almost one point. At 10 m the pattern is ≈1.35 m (was ≈0.9 m). The pattern depends on the shot number, so client prediction and server agree. Pistol unchanged.
- **BONE ARCHON laser:** `BALANCE.bossLaser` — 33 damage/s per each of two beams (was 42), beam 2.2 s / 2.6 s enraged (was 2.5/3.0), after a beam cooldown 6 s / 4.5 s enraged (previously the laser could repeat right away). In co-op damage is additionally multiplied by enemy damage scaling.
- **Parking:** cars are marked in the mesh, and the wave shader keeps them under the water surface behind the flood front — roofs no longer stick out above the water.
- **Laser sound:** the hum is muted immediately when the boss dies, the player dies, the team loses, a new run starts, or return to menu; late snapshots in co-op no longer restart it.

**Lighting (v1.3).** Dark zones (parking, arcade, depths, and flooding) are slightly brighter: more ambient light and less fog, but darkness, CRT noise, and contrast are preserved; bright zones are unchanged. Check — `tests/lighting.mjs` (brightness against the v1.2 reference and readability of enemies, weapons, and pickups).

---

## Contributing
Pull requests and patches are welcome. Before opening a PR, make sure your change meets these requirements:

- **You tested it yourself and it doesn't break the game.** Play a real game, not just unit tests: solo (`index.html` via `file://`) and, if the change touches networking or co-op, a co-op run (`node server.js`, 2–5 tabs or the bot/browser suites). Exercise the relevant edge cases — pause, death/revive, zone change, shop, reconnection, and both languages (EN/RU).
- **No known bugs in the feature.** If something is broken or untested, say so in the PR description instead of hiding it; don't ship known regressions.
- **No new errors or warnings in the browser console** while playing through the changed flow.
- **UI text goes through localization.** Add new strings to both `LOC_EN` and `LOC_RU` in `src/00_lang.js` with the same key structure; never inline them in screens. The build and `tests/locale.cjs` check that the tables match.
- **Respect the build and module order.** Client files in `src/` are concatenated alphabetically into one closure; keep dependency order and don't rename numbered files without updating the references. Generated `index.html` and `shots/` are not committed.
- **Shared code stays shared.** Movement, weapons, and level generation live in `src/` and are loaded by the server via `server/shared.js`. If you change the network protocol, bump `NET_PROTO` in `src/00_config.js` and describe the change. Balance edits go to `BALANCE` / `NETCFG` in `src/00_config.js`, not scattered magic numbers.
- **Run the build and applicable tests.** At minimum `npm run build`; for code changes run the relevant unit suites (`node --test tests/*.cjs`) and, where applicable, `npm run test:bots`, `npm run test:balance`, and the browser suites from [TESTS.md](TESTS.md) (note: it is in Russian). Add a test for every new function in a separate file under `tests/`.
- **Follow the existing style.** Two-space indentation, semicolons, camelCase functions/variables, UPPERCASE constants. Split files that grow beyond 400 lines. No formatter or linter is configured.
- **PR and commits.** Explain what changed and why, list the commands you ran with results, and describe your manual testing (solo/co-op, browsers/devices); include screenshots for visual changes. Keep unrelated edits out. Write commit titles and PR titles/descriptions in English; use concise commit titles with consecutive `+ Added…` / `+ Improved…` / `+ Fixed…` body lines.

If you found a bug in an existing feature and aren't fixing it in the same PR, open an issue with reproduction steps instead.

---

## Tests
Automated tests (bots, co-op scenarios, Playwright browser tests, screenshot comparison) and run commands are described in [TESTS.md](TESTS.md) (in Russian). For tests the server is started with `LR_DEBUG=1`, e.g. `PORT=8099 LR_DEBUG=1 node server.js`.

---

## Structure
- `index.html` — built game: client, solo and co-op. Build artifact: not stored in this folder, created by `npm run build` (and automatically on `npm start`).
- `index.src.html` — HTML template (two canvases: 3D and UI).
- `src/*.js` — client modules:
  - `00_config` — constants, `NETCFG`, `BALANCE`, protocol;
  - `01–04` — utilities, GL, textures, meshes;
  - `05_levels` — level generator (deterministic, multi-keep);
  - `06_audio` — sound engine (`AudioBase`: context, mixer, zone music), `06b_audio_sfx` — sound effects (`AudioEngine`, `AUDIO` object);
  - `07_render`;
  - `08_player` — shared `moveCore`/`netStep`;
  - `09_fx`, `10_enemies`, `11_boss`;
  - `12_game` — solo loop;
  - `13_main` — frame, render, UI compositing into the CRT shader, test API;
  - `14_net` — network, reconnect, localization of network messages;
  - `15_coop` — co-op client (prediction, interpolation, events);
  - **`16_ui`** — UI core: scaling, pixel text, panels, widgets, input, navigation sounds, layout check;
  - **`17_screens`** — all menu screens;
  - **`18_hud`** — solo and co-op in-game HUD, feed, world labels, tables;
  - **`19_tape`** — "LOST TAPE" mechanic + frame-by-frame sound state (`sndFrame`);
  - **`20_f11`** — F11 VHS hint;
  - **`21_water`** — tidal wave and flooding (water, underwater tint, camera film);
  - **`22_look`** — character appearance: state and saving, player model, preview, icons, CHARACTER screen;
  - **`23_items`** — shop items in solo (railgun beam, grenade, slow), their effects in co-op, solo coin accrual;
  - **`24_shop`** — LEVEL SHOP: run coins, aim and E (goods, tape), buying, timer, entry card, `[E] NAME — PRICE` hint;
  - **`00_lang`** — localization: `LOC_EN` / `LOC_RU`, live `LOC`, language in `lr_settings.lang`, `?lang=`.
- `server.js` — HTTP (serves `index.html`, `/stats`) + WebSocket, rooms, lobby, host, reconnect, rate limit.
- `server/shared.js` — loads shared game code from `src/`; `server/sim.js` — authoritative run simulation.
- `tests/` — bots (`botlib.mjs`), scenarios, browser tests; `imgdiff.py` — screenshot comparison (Pillow).
- `build.js` — builds `index.html` from `index.src.html` and `src/*.js`: `npm run build` (or `node build.js`); `build.py` — the same in Python: `python3 build.py`.
- `TESTS.md` — test description.

## Limitations
- Browser prototype: models are built from primitives, sound and textures are generated by code. Requires WebGL2.
- The server keeps rooms in memory. After a process restart rooms are gone; there is no database or accounts.
- Transport is WebSocket (TCP). With heavy packet loss, pauses are possible until retransmission (head-of-line blocking).
- Anti-cheat is basic: authoritative simulation, command budget, validation. No encryption or anti-cheat — use WSS via nginx.
- Coins live only within one run and are not saved anywhere; in co-op the server counts and validates them.
- Lag compensation for hits is capped at 350 ms. With ping above 300 ms, shooting fast targets feels worse.
- Co-op pause doesn't stop the world. If the window is minimized, the browser may throttle the tab.
- UI is designed for windows from 320×200. In smaller windows part of the interface is cut off. In windows up to 640×360 the UI scale factor is 1, so text is small.
- The server truncates callsigns longer than 12 characters; in narrow places (world labels) the name may be shortened with an ellipsis.
- The font is a custom 5×7 pixel font (Latin, Cyrillic, digits, OSD symbols). Other Unicode characters in names are stripped.
- On weak GPUs lower "Resolution" in settings.
- Fullscreen for the F11 hint is detected heuristically (`fullscreenElement`, `display-mode: fullscreen`, window size ≈ screen size); in kiosk modes and some multi-monitor setups the hint may not appear.
- The wave is a visual effect: it doesn't push players or deal damage (as before). Water height is computed from the wave shape without wall splashes.
