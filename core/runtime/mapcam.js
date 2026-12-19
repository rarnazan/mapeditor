/**
 * mapcam.js — a topic-agnostic virtual camera for map films (pairs with mapfx.js).
 *
 * The camera is a pure function of time: `cam.at(t)` → { x, y, s } where (x, y) is the world point at the centre
 * of the frame and `s` is the scale (screen px per world unit). Nothing here uses Math.random()/Date.now().
 * Moves are queued with `.dive() .pullBack() .reveal() .streetZoom() .steps() .follow() .pan() .cuts()`; every move
 * starts from wherever the previous one ended, so a film's camera is just a list of moves.
 *
 *   const cam = new MapCamera({ x: wx(15), y: wy(48), s: 0.14 })
 *     .dive({ a: 0.5, d: 3.5, to: { x: wx(22), y: wy(43.5), s: 0.6 } })
 *     .follow({ a: 6, d: 5, path: routePts, s: 0.5 });
 *   const c = cam.at(t);                       // then: toScreen(c, st, wx(lon), wy(lat))  or  applyWorld(ctx, c, st)
 *
 * Effect index (matches the picker cards): dive, pullBack, streetZoom, steps (three-step zoom), follow, pan (coast /
 * strait slide), reveal, cuts (hard cuts with a punch-zoom).
 */
import { clamp, lerp, smoothstep, smootherstep } from "./motion.js";

const U = (u) => clamp(u, 0, 1);
const EASE = {
  out: (u) => 1 - Math.pow(1 - U(u), 3),
  inout: (u) => smootherstep(0, 1, U(u)),
  linear: (u) => U(u),
};

/**
 * Zoom/pan between two camera states. Zoom is interpolated in log space (constant perceived speed); position is
 * interpolated in 1/s so the destination stays put on screen while zooming (no "overshoot and slide back").
 * arc bends the path sideways by that fraction of the travelled distance.
 */
export function between(a, b, e, arc = 0) {
  const ls = lerp(Math.log(a.s), Math.log(b.s), e), s = Math.exp(ls);
  const den = 1 / b.s - 1 / a.s;
  const g = Math.abs(den) < 1e-12 ? e : (1 / s - 1 / a.s) / den;
  let x = lerp(a.x, b.x, g), y = lerp(a.y, b.y, g);
  if (arc) { const dx = b.x - a.x, dy = b.y - a.y, k = Math.sin(Math.PI * clamp(g, 0, 1)) * arc; x += -dy * k; y += dx * k; }
  return { x, y, s };
}

function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
/** World point at fraction f (0..1) of a polyline's length. */
export function pointAlong(pts, f) {
  const target = polyLen(pts) * clamp(f, 0, 1); let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + seg >= target || i === pts.length - 1) { const u = seg ? clamp((target - acc) / seg, 0, 1) : 0; return { x: lerp(pts[i - 1][0], pts[i][0], u), y: lerp(pts[i - 1][1], pts[i][1], u) }; }
    acc += seg;
  }
  return { x: pts[0][0], y: pts[0][1] };
}

export class MapCamera {
  constructor(start) { this.start = { ...start }; this.segs = []; }
  _add(seg) { this.segs.push(seg); this.segs.sort((p, q) => p.a - q.a); return this; }

  /** Glide in on a region (ease-out, slight sideways arc) — "küreden bölgeye dalış". */
  dive({ a, d, to, arc = 0.06 }) { return this._add({ type: "move", a, d, to, ease: "out", arc }); }
  /** Pull away to a wide shot to show the whole picture. */
  pullBack({ a, d, to }) { return this._add({ type: "move", a, d, to, ease: "inout", arc: 0 }); }
  /** Continent → one country: slow, symmetrical move (labels can grow with it). */
  reveal({ a, d, to }) { return this._add({ type: "move", a, d, to, ease: "inout", arc: 0.03 }); }
  /** Country → city → street at a constant zoom rate through the given stops (each { x, y, s }). */
  streetZoom({ a, d, stops }) { return this._add({ type: "stops", a, d, stops }); }
  /** Stepped zoom: one level per sentence (kıta → ülke → bölge). Each step moves ~55 % of its slot, then holds. */
  steps({ a, d, to, move = 0.55 }) { return this._add({ type: "steps", a, d, to, move }); }
  /** Camera follows the head of a route being drawn. path = world points; s = zoom while following. */
  follow({ a, d, path, s, lag = 0.04, ease = "inout" }) { return this._add({ type: "follow", a, d, path, s, lag, ease }); }
  /** Slide steadily along a coast / strait polyline (no lag, eased ends). */
  pan({ a, d, path, s }) { return this._add({ type: "follow", a, d, path, s, lag: 0, ease: "inout" }); }
  /** Hard cuts: shots = [{ at, to }] (at = seconds after `a`). `punch` zooms in briefly after each cut. */
  cuts({ a, d, shots, punch = 0.1, decay = 5 }) { return this._add({ type: "cuts", a, d, shots, punch, decay }); }

  _end(seg, from) {
    switch (seg.type) {
      case "move": return { ...seg.to };
      case "stops": return { ...seg.stops.at(-1) };
      case "steps": return { ...seg.to.at(-1) };
      case "follow": { const p = pointAlong(seg.path, 1); return { x: p.x, y: p.y, s: seg.s }; }
      case "cuts": return { ...seg.shots.at(-1).to };
      default: return from;
    }
  }
  _eval(seg, from, t) {
    const u = U((t - seg.a) / seg.d);
    switch (seg.type) {
      case "move": return between(from, seg.to, EASE[seg.ease](u), seg.arc);
      case "stops": {
        const pts = [from, ...seg.stops], n = pts.length - 1, f = u * n, i = Math.min(n - 1, Math.floor(f));
        return between(pts[i], pts[i + 1], f - i);                                        // linear in log-zoom within each leg
      }
      case "steps": {
        const n = seg.to.length, f = u * n, i = Math.min(n - 1, Math.floor(f)), lu = f - i, prev = i === 0 ? from : seg.to[i - 1];
        return between(prev, seg.to[i], EASE.inout(U(lu / seg.move)));
      }
      case "follow": {
        const e = EASE[seg.ease](u), head = pointAlong(seg.path, Math.max(0, e - seg.lag)), b = smoothstep(0, 0.2, u);
        return { x: lerp(from.x, head.x, b), y: lerp(from.y, head.y, b), s: Math.exp(lerp(Math.log(from.s), Math.log(seg.s), b)) };
      }
      case "cuts": {
        const local = t - seg.a; let cur = null, at = 0;
        for (const sh of seg.shots) if (local >= sh.at) { cur = sh.to; at = sh.at; }
        if (!cur) return from;
        return { x: cur.x, y: cur.y, s: cur.s * (1 + seg.punch * Math.exp(-(local - at) * seg.decay)) };
      }
      default: return from;
    }
  }
  /** Camera state at time t. */
  at(t) {
    let state = { ...this.start };
    for (const seg of this.segs) {
      if (t < seg.a) return state;
      if (t < seg.a + seg.d) return this._eval(seg, state, t);
      state = this._end(seg, state);
    }
    return state;
  }
  /** For `cuts` segments: { i, since } of the shot active at t (use `since` for mapfx.cutFlash), or null. */
  cutInfo(t) {
    for (const seg of this.segs) {
      if (seg.type !== "cuts" || t < seg.a || t >= seg.a + seg.d) continue;
      const local = t - seg.a; let i = -1;
      seg.shots.forEach((sh, k) => { if (local >= sh.at) i = k; });
      return i < 0 ? null : { i, since: local - seg.shots[i].at };
    }
    return null;
  }
}

/** World → screen for a camera state. shiftY nudges the frame centre (e.g. to leave room for a title). */
export function toScreen(cam, st, wx, wy, shiftY = 0) { return [st.W / 2 + (wx - cam.x) * cam.s, st.H / 2 + shiftY + (wy - cam.y) * cam.s]; }
/** Apply the camera's world transform to ctx (call inside save()/restore()); returns px = world units per screen px. */
export function applyWorld(ctx, cam, st, shiftY = 0) {
  ctx.translate(st.W / 2, st.H / 2 + shiftY); ctx.scale(cam.s, cam.s); ctx.translate(-cam.x, -cam.y); return 1 / cam.s;
}
