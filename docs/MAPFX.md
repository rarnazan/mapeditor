# mapfx — map-explainer effects library

`core/runtime/mapfx.js` is a topic-agnostic set of Canvas2D effects for map films (history, geopolitics, geography). Every function is a pure function of its arguments — pass a progress `p` (0‥1) or time `t` and it draws that exact frame, so renders stay deterministic (no `Math.random()`, no `Date.now()`; seeded noise only).

Live demo, one scene per effect: `projects/mapfx-demo/index.html` (`node core/render/readcheck.mjs projects/mapfx-demo/index.html --aspect both`).

```js
import * as fx from "/core/runtime/mapfx.js";
import { COARSE } from "/projects/osmanli/geo.js";        // baked Natural Earth countries: [{ n, d }]
const TURKEY = fx.regionOf(COARSE, "Turkey");              // { paths, box, cx, cy }
```

## Two coordinate conventions

* **Screen functions** take pixel coordinates: arrows, routes, labels, badges, icons, characters.
* **Region functions** fill `Path2D` regions in **world space**. Call them while the map's world transform is active (`translate`/`scale` applied) and pass `px = 1 / scale` so strokes stay crisp at any zoom.

## Effects

| Effect | Function | Notes |
|---|---|---|
| Red X opener | `hookX(ctx, {x, y, p, t})` | slams in, then pulses |
| Glowing region | `glowRegion(ctx, region, {p, color, px, t})` | neon outline + soft fill |
| Dim everything else | `dimOutside(ctx, region, {p, alpha, px})` | spotlight on the subject |
| Flowing route | `flowRoute(ctx, pts, {p, t, color})` | draws on, then light keeps flowing; use a red colour for a danger route |
| Dimension arrow | `measure(ctx, a, b, {p, label, dotted})` | "160 km" style |
| Border line | `borderLine(ctx, pts, {p, thick})` | drawn-on, with round cap |
| Curved / ground labels | `curvedLabel(ctx, s, pts, …)`, `groundLabel(ctx, s, x, y, …)` | rivers and straits / names lying on the map |
| Hatched fill | `hatchFill(ctx, region, {base, color, spacing, px, t})` | tarama dolgu |
| Flag-style fill | `flagFill(ctx, region, {bands, dir, emblem, px, p})` | tricolour, bands, star/crescent/cross/disc |
| Waving banner | `bannerBadge(ctx, x, y, {w, h, bands, emblem, t, p})` | sancak / flag badge |
| Character badge | `charBadge(ctx, {x, y, r, icon, label, region, p})` | optionally country-shaped (`silhouette`) |
| Icons | `drawIcon(ctx, name, x, y, s)` | knight, janissary, sultan, merchant, ship, coin, sword, castle, scroll |
| Cartoon narrator | `narrator(ctx, {x, y, who, line, t, p})` | bilge / janissary / sultan / merchant / knight + speech bubble |
| Clouds | `cloudLayer(ctx, {W, H, t, count, seed, scale})` | seeded, drifting |
| One colour per entity | `fillRegions(ctx, [{region, color}], {px, p})` | also for continents (`colorFor(i)` palette) |
| Cut rhythm | `shotAt(t, cuts)`, `punchZoom(local)`, `cutFlash(ctx, W, H, local)` | drive your camera from these |
| Relief shading | `terrain(ctx, region, {seed, alpha, p})` | procedural hill-shade, no image files |
| Arrow | `arrow(ctx, a, b, {p, t, bend})` | bold, curved, head pops |
| Sticky note | `sticky(ctx, s, x, y, {p, color})` | "KÂĞIT ÜSTÜNDE", "EN AZ 12" |
| Ship route | `shipRoute(ctx, pts, {p, t, icon})` | dotted line + travelling icon |
| Flight arc | `flightArc(ctx, a, b, {p, t, icon})` | envoy / coin / scroll along a curve |

Helpers: `regionOf`, `boundsOfD`, `curvePts`, `colorFor`, `COLORS`.

## Using it for a new topic

1. Pick the regions with `regionOf(COARSE, [...])` (or bake your own geo with `projects/osmanli/tools/bake-geo.mjs`).
2. In your frame function: draw the base map, then call effects with `p` derived from `t` (e.g. `smootherstep(t0, t1, t)`).
3. Keep real words (titles, captions) in `st.drawText` so `readcheck` can verify them; the library draws decorative overlays only.
4. Run `node core/render/readcheck.mjs <your.html> --aspect both`.

## Opening hooks (`core/runtime/mapfx-hooks.js`)

Nine hook *mechanisms* distilled from ten reference shorts (their structure, not their footage or wording): which visual idea opens the film, in what order, how fast. Each is a pure function of local time `l`; pick one with `pickHook(topicLine)` (Turkish or English, word-boundary keyword scoring, falls back to `titleCard`).

```js
import { hooks, HOOKS, pickHook, keywordLine, whatIfProgress } from "/core/runtime/mapfx-hooks.js";
const env = { ctx, st, scr: (lon, lat) => [x, y], sw: (wx, wy) => [x, y], world: (fn) => fn(px) };   // see projects/mapfx-hooks-demo
const [{ id }] = pickHook("Afrika'dan Avrupa'ya yürüyerek geçilemez");                               // → "impossible"
hooks[id](env, t - t0, { /* pattern options */ });
```

| Hook | Mechanism | Topic cues | Options |
|---|---|---|---|
| `impossible` | dashed route runs, red X slams in where it cannot continue | geçilemez, yol, boğaz, engel | `route, breakAt, beyond` |
| `spotlight` | dim the world, hatch the odd country, red warning line + arrow | garip, tuhaf, sınır, enklav | `region, line1, line2` |
| `splitStat` | glowing dividing line, two pictogram crowds, percentages count up | yüzde, nüfus, yaşıyor | `line, a, b` |
| `closeness` | two flag badges, laser between them, distance measured | arası, km, yakın, mesafe | `a, b, label` |
| `crowd` | a region burns, one country stays green | savaş, yanarken, istisna | `region, fires, exception, title, label` |
| `whatIf` | a DELETE key is pressed; the map fades (`whatIfProgress(l)`) | ya olsaydı, silseydi | `label` |
| `counter` | number counts up while arrows close in on the target | yıl, boyunca, kuşatma | `at, from, to, unit, note` |
| `titleCard` | white band + red ribbon headline, "?" badge, cartoon narrator | kaç, bugün, imparatorluk | `line1, line2, badge, who` |
| `zoomNowhere` | arrow into empty space "BURADA?", then the tiny dot answers (pair with a `mapcam` dive) | ada, küçük, nerede, uzak | `at, name, hint, from` |

Helpers: `keywordLine(st, [[text, highlighted]…], cx, y)` (yellow keyword in a caption), `people()` (pictogram row), `flame()`. Sounds: every hook has a `hook_<name>` entry in `mapfx-sfx.js` (`sfxTimeline([{ id: "hook_impossible", t: 0 }])`). Demo (one hook per scene, topic line → `pickHook` → pattern): `projects/mapfx-hooks-demo/index.html`. Pick the hook that fits the topic and use it in the first seconds without asking.

## Camera (`core/runtime/mapcam.js`)

A virtual camera that is a pure function of time. Queue moves; each starts where the previous one ended.

```js
import { MapCamera, toScreen, applyWorld } from "/core/runtime/mapcam.js";
const cam = new MapCamera({ x: wx(15), y: wy(47), s: 0.21 })           // s = screen px per world unit
  .dive({ a: 0.4, d: 3.8, to: { x: wx(22), y: wy(43.5), s: 0.66 } })    // küreden bölgeye dalış
  .follow({ a: 6, d: 4.5, path: routeWorldPts, s: 0.62 });             // rotayı takip et
const c = cam.at(t);                       // frame function: toScreen(c, st, wx(lon), wy(lat))  /  applyWorld(ctx, c, st)
```

| Move | Call | Use for |
|---|---|---|
| Dive | `dive({a, d, to})` | globe / continent → region, ease-out with a slight arc |
| Pull back | `pullBack({a, d, to})` | wide shot to show the whole picture (the final "12 devlet") |
| Reveal | `reveal({a, d, to})` | continent → one country, slow and symmetrical |
| Street zoom | `streetZoom({a, d, stops})` | country → city → street at a constant zoom rate |
| Three-step zoom | `steps({a, d, to: [...]})` | one zoom level per sentence |
| Follow | `follow({a, d, path, s})` | camera rides the head of a route being drawn (progress = `smootherstep`) |
| Pan | `pan({a, d, path, s})` | slide along a coast / strait at steady speed |
| Cuts | `cuts({a, d, shots})` + `cam.cutInfo(t)` | hard cuts with a punch zoom; pair with `cutFlash` |

Zoom is interpolated in log space and position in 1/scale, so the target stays put on screen while zooming (no overshoot). Demo: `projects/mapcam-demo/index.html`.

## Sound

`core/runtime/mapfx-sfx.js` maps every effect — and every camera move (`dive`, `pullBack`, `reveal`, `streetZoom`, `steps`, `follow`, `pan`, `cuts`) — to engine sounds (`sfxTimeline([{ id: "hookX", t: 0.4 }, …])` → `events`). It uses only sounds `core/audio/synth_audio.py` already synthesizes.

Basis: an audio analysis of the ten reference shorts (voice-over + score + effects, all 44.1 kHz stereo, −14…−19 LUFS integrated, peaks −3…+0.3 dBFS):

| Finding | Value | What we did |
|---|---|---|
| Voice dominates; effects and score sit in the centre of the mix under it | side (L−R) channel is 14–32 LU below the mid; only *Darién* (−33 LUFS side) and *İsviçre* (−36) have clear stereo content | keep effects short and centred, duck under voice (the mixer already does) |
| Accents are sparse | about one stereo accent per 3–4 s (e.g. Konstantinopolis 45 in 127 s, Osmanlı 11 in 41 s) | `sfxTimeline` thins crowded hits (`minGap`), essential hits (`prio 1`) survive |
| Two accent shapes | low "thuds" (≥50 % energy below 200 Hz, decay 0.05–0.3 s) and crisp "ticks" (≥90 % above 2.5 kHz, decay ≤ 0.05 s) | `impact`/`sub_drop`/`pop` for weight, `data_tick`/`click` for UI-like reveals |
| Whooshes are rare | 0–1 per minute (Konstantinopolis ≈ 3/min) | one `whoosh` per travelling line, none for static fills |
| Sound lands just after the picture | median +0.05…+0.10 s after the nearest visual cut (n = 5 videos with enough cuts) | `LEAD = 0.08 s` |
| Tension beats use repeated low pulses | e.g. Darién: 4 low hits 0.3 s apart, later a ~0.4 s heartbeat | `dangerRoute` = `sub_drop` + soft `whoosh`; repeat `sub_drop` yourself for a heartbeat |
| Score character | stationary (pad/drone) share 0.45–0.86; Osmanlı video is dark (bed centroid ≈ 330 Hz) | keep `docu_drone` / `minimal_pad` for history films |

Caveats: the voice masks quiet effects, so counts are a lower bound and the sound *kinds* are inferred from band energy and decay (heuristic), not from isolated stems. Treat the table as a tuned starting point and adjust gains by ear.

Camera sounds are deliberately soft and sparse (whooshes are rare in the references): one `whoosh` for a dive, `sub_drop` + late `chime` for a reveal, `riser` + arrival `click` for a street zoom, a `click` per zoom step or cut (`times: [...]` gives uneven cut rhythms).

Unit checks for the pure helpers: `node core/tests/mapfx.test.mjs`.
