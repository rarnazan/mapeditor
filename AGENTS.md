# mapeditor — Agent Guide

Code-only map film studio, extracted from the MIT-licensed `explainer-video` engine (`rarnazan/explainer-video`). **Start with `HANDOFF.md`** — it carries everything learned so far.

## Key Entry Points
- **Handoff / memory**: [`HANDOFF.md`](HANDOFF.md)
- **Map effects library** (`mapfx`): [`docs/MAPFX.md`](docs/MAPFX.md) — for any map-based film (history, geopolitics, geography), use the effects (`core/runtime/mapfx.js`), camera moves (`core/runtime/mapcam.js`) and their matching sounds (`core/runtime/mapfx-sfx.js`) that fit the topic (glow/dim, routes, measure arrows, hatch/flag fills, badges, narrator, dive/pull-back/follow/cuts, …) — and open the film with the opening hook (`core/runtime/mapfx-hooks.js`, `pickHook(topic)`) that fits the topic without asking the user first. The user pre-approved this.

## Golden Guardrails
1. **Deterministic Frame Function**: Scene visuals must depend strictly on `t` (seconds). Never use `Math.random()` or wall-clock `Date.now()`.
2. **Dual-Aspect Native**: Every scene must adapt cleanly to `16:9` (`1920×1080`) and `9:16` (`1080×1920`) using `st.isPortrait` and `st.safe`.
3. **Mandatory QA**: Always run `node core/render/readcheck.mjs <style-or-html> --aspect both` and `npm test` after modifying core runtime or a project.
4. **Live render panel on every render**: render every video through `node core/scripts/render-dashboard.mjs <html> --aspect <a> --out <mp4> --port <n> --linger 5` (start it detached with `setsid nohup … & disown`), never with a bare `build-film`. While it runs, mirror its `/state.json` into the user's "Canlı Render Paneli" artifact (db document `render/state`) without being asked. The user pre-approved this.
