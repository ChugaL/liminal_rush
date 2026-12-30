# Repository Guidelines

## Project Structure & Module Organization

LIMINAL//RUSH is a procedural WebGL2/Web Audio shooter with an authoritative Node.js WebSocket co-op server. `src/` contains numbered client scripts, concatenated alphabetically into one closure; preserve dependency order when adding modules. `index.src.html` is the template; generated `index.html` is ignored by Git. `server.js` hosts HTTP/WebSocket services; `server/shared.js` and `server/sim.js` hold shared logic and simulation. Tests live in `tests/`; generated screenshots go in ignored `shots/`. Graphics and audio are procedural rather than external assets.

## Build, Test, and Development Commands

Use Node.js 18 or newer.

- `npm install`: install dependencies.
- `npm run build`: assemble the standalone `index.html` client.
- `npm start`: rebuild and serve at `http://localhost:8080`.
- `node --test tests/upgrade-session.cjs tests/text-render.cjs`: run Node unit tests.
- `npm run test:bots` / `npm run test:balance`: run bot integration and balance suites.

For integration tests, start a debug server in another PowerShell terminal: `$env:LR_DEBUG='1'; node server.js`. See `TESTS.md` for suite-specific ports and options. There is no `npm test` script.

## Coding Style & Naming Conventions

All interface copy lives in `src/00_lang.js` (`LOC_EN` / `LOC_RU` tables, read through the live `LOC` proxy). Add new UI strings there in both languages instead of inlining them in screens; English is the default and `?lang=ru` / the settings row switch at runtime.

Follow existing JavaScript: two-space indentation, semicolons, camelCase functions/variables, and uppercase constants. Preserve numbered client filenames such as `08_player.js`. No formatter or linter is configured. Reuse existing helpers, keep logic extensible, avoid deeply nested conditionals, and surface failures instead of returning generic fallback values. Split files exceeding 400 lines when working within the requested scope; report unrelated refactoring opportunities separately.

## Testing Guidelines

Add tests for every new function in separate files. Use Node's test runner for `*.cjs` unit tests and descriptive feature names for `tests/<feature>.mjs` suites. Cover edge cases and both solo/co-op behavior where applicable. Browser suites use Playwright and Chromium; existing import and executable paths may need local configuration. Reuse `tests/uilib.mjs` for canvas UI automation. Run the build and applicable suites before committing; document any unavailable checks. No numeric coverage threshold is configured.

## Commit & Pull Request Guidelines

Use concise English commit titles and detailed bodies with consecutive `+ Added...`, `+ Improved...`, or `+ Fixed...` lines. Commit each completed, validated change separately. PR titles and descriptions must be in English; they should explain behavior changes, link relevant issues, list validation commands/results, and include screenshots for visual changes. Keep unrelated edits out.
