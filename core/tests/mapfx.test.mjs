// Pure-function checks for core/runtime/mapfx.js (no canvas needed). Run: node core/tests/mapfx.test.mjs
import assert from "node:assert/strict";
import { boundsOfD, colorFor, COLORS, shotAt, punchZoom, curvePts } from "../runtime/mapfx.js";

// bounds of a relative/absolute path, the way geo.js emits it
assert.deepEqual(boundsOfD("M10 20l30 0 0 15 -30 0z"), { x: 10, y: 20, w: 30, h: 15 });
assert.deepEqual(boundsOfD("M0 0L5 5H9V1z"), { x: 0, y: 0, w: 9, h: 5 });

// palette wraps and never returns undefined (negative indices too)
assert.equal(colorFor(0), COLORS[0]);
assert.equal(colorFor(COLORS.length), COLORS[0]);
assert.equal(colorFor(-1), COLORS[COLORS.length - 1]);

// cut rhythm
const cuts = [0, 0.6, 1.2];
assert.equal(shotAt(0.3, cuts, 1.8).i, 0);
assert.equal(shotAt(0.7, cuts, 1.8).i, 1);
assert.ok(Math.abs(shotAt(0.9, cuts, 1.8).local - 0.3) < 1e-9);
assert.ok(Math.abs(shotAt(1.5, cuts, 1.8).dur - 0.6) < 1e-9);

// punch zoom decays toward 1 and is deterministic
assert.ok(punchZoom(0) > punchZoom(0.4) && punchZoom(5) < 1.0001);
assert.equal(punchZoom(0.25), punchZoom(0.25));

// curve sampling hits both endpoints
const c = curvePts([0, 0], [100, 0], 0.3, 10);
assert.deepEqual(c[0], [0, 0]); assert.deepEqual(c.at(-1), [100, 0]); assert.equal(c.length, 11);

console.log("mapfx: ok");

// sound plan: every effect has hits, all sounds exist in the synth, hits trail the visual by LEAD, rapid reveals keep their rhythm
const { SFX, LEAD, sfxFor, sfxTimeline } = await import("../runtime/mapfx-sfx.js");
const { readFileSync } = await import("node:fs");
const synth = readFileSync(new URL("../audio/synth_audio.py", import.meta.url), "utf8");
for (const [id, hits] of Object.entries(SFX)) for (const h of hits) assert.ok(synth.includes(`"${h.sfx}"`) || h.sfx === "stamp" || h.sfx === "ping", `${id}: unknown sfx ${h.sfx}`);
assert.ok(Math.abs(sfxFor("thick", 5)[0].t - (5 + LEAD)) < 1e-9);
assert.equal(sfxTimeline([{ id: "fillRegions", t: 1, count: 8 }]).length, 8);
assert.ok(sfxTimeline([{ id: "hookX", t: 0.2 }]).every((e) => e.t >= 0 && !("prio" in e)));
console.log("mapfx-sfx: ok");

// camera: every move lands exactly on its target, holds between moves, and chains from the previous move
const { MapCamera, between, pointAlong } = await import("../runtime/mapcam.js");
const A = { x: 0, y: 0, s: 0.1 }, B = { x: 500, y: 300, s: 0.8 };
const near = (p, q, e = 1e-6) => Math.abs(p.x - q.x) < e && Math.abs(p.y - q.y) < e && Math.abs(p.s - q.s) < e * 10;
assert.ok(near(between(A, B, 0), A) && near(between(A, B, 1), B));
const cam = new MapCamera(A).dive({ a: 1, d: 2, to: B }).pullBack({ a: 5, d: 2, to: A });
assert.ok(near(cam.at(0), A) && near(cam.at(1), A));          // holds before the first move
assert.ok(near(cam.at(3), B) && near(cam.at(4.9), B));        // lands and holds
assert.ok(near(cam.at(7), A) && near(cam.at(99), A));
assert.ok(cam.at(2).s > A.s && cam.at(2).s < B.s);            // in between while moving
assert.deepEqual(cam.at(2), cam.at(2));                       // deterministic
// zoom is monotonic in a dive (no overshoot)
let prev = 0; for (let t = 1; t <= 3; t += 0.1) { const s = cam.at(t).s; assert.ok(s >= prev - 1e-9); prev = s; }
// steps: one landing per level
const st = new MapCamera(A).steps({ a: 0, d: 3, to: [{ x: 1, y: 1, s: 0.2 }, { x: 2, y: 2, s: 0.4 }, { x: 3, y: 3, s: 0.8 }] });
assert.ok(near(st.at(0.99), { x: 1, y: 1, s: 0.2 }, 1e-3 * 5) || st.at(0.99).s > 0.19);
assert.ok(near(st.at(3), { x: 3, y: 3, s: 0.8 }));
// follow: ends at the path end with the follow zoom; pointAlong is exact at the ends
const path = [[0, 0], [100, 0], [100, 100]];
assert.deepEqual(pointAlong(path, 0), { x: 0, y: 0 }); assert.deepEqual(pointAlong(path, 1), { x: 100, y: 100 });
const fo = new MapCamera(A).follow({ a: 0, d: 2, path, s: 0.5 });
assert.ok(near(fo.at(2), { x: 100, y: 100, s: 0.5 }));
// cuts: hard cut at the shot time, punch decays back to the shot's own zoom
const cu = new MapCamera(A).cuts({ a: 0, d: 3, shots: [{ at: 0, to: { x: 5, y: 5, s: 1 } }, { at: 1, to: { x: 9, y: 9, s: 2 } }] });
assert.equal(cu.at(1.001).x, 9); assert.ok(cu.at(1.001).s > 2 && cu.at(2.9).s < 2.001);
assert.deepEqual(cu.cutInfo(1.5).i, 1);
console.log("mapcam: ok");

// ── mapfx-hooks: topic → hook picker ──
{
  const { pickHook, HOOKS } = await import("../runtime/mapfx-hooks.js");
  const cases = [
    ["Afrika'dan Avrupa'ya yürüyerek geçilemez", "impossible"], ["İspanya'nın en garip sınırları", "spotlight"],
    ["Mısır nüfusunun yüzde 95'i neden Nil'de yaşıyor?", "splitStat"], ["Tunus ile İtalya arası sadece 145 km", "closeness"],
    ["İkinci Dünya Savaşı'nda Avrupa yanarken İsviçre neden dokunulmadı?", "crowd"], ["Ya her ülke boş topraklarını silseydi?", "whatIf"],
    ["İstanbul 2.000 yıl boyunca herkesin hedefiydi", "counter"], ["Roma İmparatorluğu topraklarında bugün kaç ülke var?", "titleCard"],
    ["Dünyanın en küçük ülkelerinden biri nerede?", "zoomNowhere"], ["Osmanlı'ya vergi ödeyen kaç Avrupa devleti vardı?", "titleCard"], ["why do 80% of people live east of this line", "splitStat"],
  ];
  for (const [q, want] of cases) { const got = pickHook(q)[0].id; if (got !== want) throw new Error(`pickHook(${q}) = ${got}, want ${want}`); }
  if (pickHook("zzz qqq")[0].id !== "titleCard") throw new Error("pickHook fallback");
  const { SFX } = await import("../runtime/mapfx-sfx.js");
  for (const id of Object.keys(HOOKS)) if (!SFX["hook_" + id]) throw new Error("missing sfx for hook_" + id);
  console.log("mapfx-hooks: ok");
}
