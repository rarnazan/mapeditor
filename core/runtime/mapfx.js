/**
 * mapfx.js — a topic-agnostic library of map-explainer effects (Canvas2D, deterministic).
 *
 * Every function is a pure function of its arguments: pass an animation progress `p` (0..1) or a time `t`
 * (seconds) and it draws that exact frame. Nothing here uses Math.random() or Date.now(); all "randomness"
 * comes from createRng / noise2D with an explicit seed, so frames are identical on every render.
 *
 * Two coordinate conventions:
 *   • SCREEN functions take pixel coordinates (arrows, routes, labels, badges, icons, characters …).
 *   • REGION functions (glow, dim, hatch, flag fill, terrain, colours) fill Path2D regions in WORLD space:
 *     call them while the map's world transform is active (translate/scale already applied) and pass
 *     `px` = world units per screen pixel (1 / scale) so line widths stay crisp at any zoom.
 *
 * Regions come from `regionOf(COARSE, ["Turkey", "Greece"])` → { paths, box } (see geo.js from bake-geo.mjs),
 * or build your own { paths: [Path2D], box: {x,y,w,h} }.
 *
 * Effect index (each name matches a card in the reference-video picker):
 *   hook      hookX                         glow      glowRegion         dim       dimOutside
 *   route     flowRoute                     measure   measure            borders   borderLine, curvedLabel, groundLabel
 *   thick     borderLine({thick})           stripes   hatchFill          flagfill  flagFill
 *   flags     bannerBadge                   charicon  charBadge, silhouette, drawIcon
 *   narrator  narrator                      clouds    cloudLayer         colors/contin  fillRegions, colorFor
 *   cuts      shotAt, punchZoom, cutFlash   heat      flowRoute in red
 *   terrain   terrain                       arrow     arrow              sticky    sticky
 *   shiproute shipRoute                     flightarc flightArc
 */
import { TAU, clamp, lerp, smoothstep, withAlpha, createRng, noise2D } from "./motion.js";

const P = (p) => clamp(p, 0, 1);
const outCubic = (x) => 1 - Math.pow(1 - P(x), 3);
const outBack = (x) => { const c = 1.70158, u = P(x) - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const SANS = '"Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

/* ───────────── shared helpers ───────────── */

/** Distinct, colour-blind-friendlier region palette (one colour per entity). */
export const COLORS = ["#e8743b", "#4f7fd6", "#d94a4a", "#37b8a7", "#f2b43a", "#8a63d2", "#4aa86b", "#d6568f"];
export const colorFor = (i) => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];

/** Bounding box of an SVG path "d" made of M/L/H/V/Z (absolute or relative) — what geo.js emits. */
export function boundsOfD(d) {
  const tok = d.match(/[MmLlHhVvZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  let i = 0, cmd = "M", x = 0, y = 0, sx = 0, sy = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const num = () => parseFloat(tok[i++]);
  const touch = () => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    switch (cmd) {
      case "M": x = num(); y = num(); sx = x; sy = y; touch(); cmd = "L"; break;
      case "m": x += num(); y += num(); sx = x; sy = y; touch(); cmd = "l"; break;
      case "L": x = num(); y = num(); touch(); break;
      case "l": x += num(); y += num(); touch(); break;
      case "H": x = num(); touch(); break;
      case "h": x += num(); touch(); break;
      case "V": y = num(); touch(); break;
      case "v": y += num(); touch(); break;
      default: x = sx; y = sy; break;                       // z
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Build a region { paths, box, cx, cy } from baked country records [{ n, d }] by name. */
export function regionOf(list, names) {
  const want = new Set(Array.isArray(names) ? names : [names]);
  const paths = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of list) {
    if (!want.has(c.n)) continue;
    paths.push(new Path2D(c.d));
    const b = boundsOfD(c.d);
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return { paths, box, cx: box.x + box.w / 2, cy: box.y + box.h / 2 };
}

function combined(paths) {
  const p = new Path2D();
  for (const q of Array.isArray(paths) ? paths : [paths]) p.addPath(q);
  return p;
}
/** The visible canvas rectangle expressed in current (world) coordinates. */
function viewRect(ctx) {
  const inv = ctx.getTransform().inverse(), c = ctx.canvas;
  const pts = [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]].map(([x, y]) => inv.transformPoint(new DOMPoint(x, y)));
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
/** Point (and heading) at distance d along a polyline. */
function polyAt(pts, d) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + seg >= d || i === pts.length - 1) {
      const u = seg ? clamp((d - acc) / seg, 0, 1) : 0;
      return { x: lerp(pts[i - 1][0], pts[i][0], u), y: lerp(pts[i - 1][1], pts[i][1], u), a: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) };
    }
    acc += seg;
  }
  return { x: pts[0][0], y: pts[0][1], a: 0 };
}
/** Sample a quadratic curve a→b bent by `bend` (fraction of the chord, + = left of travel). */
export function curvePts(a, b, bend = 0.25, n = 40) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
  const c = [mx - dy * bend, my + dx * bend], out = [];
  for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u; out.push([v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]]); }
  return out;
}
function strokePartial(ctx, pts, p) {
  const total = polyLen(pts) * P(p);
  if (total <= 0) return;
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + seg >= total) { const u = (total - acc) / (seg || 1); ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)); break; }
    ctx.lineTo(pts[i][0], pts[i][1]); acc += seg;
  }
  ctx.stroke();
}
function text(ctx, s, x, y, { size = 28, weight = 800, family = SANS, style = "normal", color = "#fff", align = "center", base = "middle", stroke = null, strokeW = 5, spacing = 0, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${style} ${weight} ${size}px ${family}`; ctx.textAlign = align; ctx.textBaseline = base; ctx.lineJoin = "round";
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing}px`;
  if (stroke) { ctx.lineWidth = strokeW; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
  ctx.restore();
}

/* ───────────── hook · glow · dim ───────────── */

/** Pulsing red "X" mark that slams onto the map (opening hook). */
export function hookX(ctx, { x, y, p = 1, t = 0, size = 64, color = "#ff3b2f" }) {
  const s = outBack(p * 1.6) * (1 + 0.06 * Math.sin(t * 9)), a = P(p * 4);
  if (a <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha = a;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.9);
  g.addColorStop(0, withAlpha(color, 0.5)); g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, size * 1.9, 0, TAU); ctx.fill();
  ctx.lineCap = "round"; ctx.shadowColor = color; ctx.shadowBlur = 24;
  for (const [w, col] of [[size * 0.34, withAlpha(color, 0.9)], [size * 0.16, "#fff"]]) {
    ctx.lineWidth = w; ctx.strokeStyle = col;
    const k1 = outCubic(p * 2), k2 = outCubic(p * 2 - 0.5), r = size * 0.5;
    ctx.beginPath(); ctx.moveTo(-r, -r); ctx.lineTo(lerp(-r, r, k1), lerp(-r, r, k1)); ctx.stroke();
    if (k2 > 0) { ctx.beginPath(); ctx.moveTo(r, -r); ctx.lineTo(lerp(r, -r, k2), lerp(-r, r, k2)); ctx.stroke(); }
  }
  ctx.restore();
}

/** Neon outline + soft fill around a region (world space). */
export function glowRegion(ctx, region, { p = 1, color = "#5dff8a", px = 1, fill = 0.28, t = 0 } = {}) {
  const a = P(p); if (a <= 0) return;
  const path = combined(region.paths), pulse = 1 + 0.12 * Math.sin(t * 3);
  ctx.save(); ctx.lineJoin = "round";
  ctx.globalAlpha = a * fill * pulse; ctx.fillStyle = color; ctx.fill(path, "evenodd");
  ctx.globalAlpha = a; ctx.shadowColor = color; ctx.shadowBlur = 30;
  for (const [w, al] of [[10, 0.25], [5, 0.55], [2, 1]]) { ctx.lineWidth = w * px; ctx.strokeStyle = withAlpha(color, al); ctx.stroke(path); }
  ctx.restore();
}

/** Spotlight: darken everything outside the region so the subject stands alone. */
export function dimOutside(ctx, region, { p = 1, alpha = 0.66, color = "#04090c", px = 1, rim = "#ffffff" } = {}) {
  const a = P(p); if (a <= 0) return;
  const v = viewRect(ctx), hole = new Path2D();
  hole.rect(v.x - v.w, v.y - v.h, v.w * 3, v.h * 3); hole.addPath(combined(region.paths));
  ctx.save(); ctx.globalAlpha = a * alpha; ctx.fillStyle = color; ctx.fill(hole, "evenodd");
  ctx.globalAlpha = a * 0.55; ctx.lineWidth = 2 * px; ctx.strokeStyle = rim; ctx.lineJoin = "round"; ctx.stroke(combined(region.paths));
  ctx.restore();
}

/* ───────────── lines: routes · measure · borders ───────────── */

/** Animated route that draws on, then keeps flowing light along it. pts in screen px. */
export function flowRoute(ctx, pts, { p = 1, t = 0, color = "#ffd23a", width = 8, glow = 18, speed = 90, dash = [26, 30] } = {}) {
  if (pts.length < 2 || P(p) <= 0) return;
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.shadowColor = color; ctx.shadowBlur = glow;
  ctx.lineWidth = width + 6; ctx.strokeStyle = "rgba(6,12,16,0.55)"; strokePartial(ctx, pts, p);
  ctx.lineWidth = width; ctx.strokeStyle = color; strokePartial(ctx, pts, p);
  ctx.shadowBlur = 0; ctx.lineWidth = width * 0.42; ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.setLineDash(dash); ctx.lineDashOffset = -t * speed; strokePartial(ctx, pts, p);
  ctx.restore();
}

/** Double-headed dimension arrow with a distance label ("160 km"). a, b in screen px. */
export function measure(ctx, a, b, { p = 1, label = "", color = "#ffffff", size = 34, dotted = false, family = SANS } = {}) {
  const k = outCubic(p); if (k <= 0) return;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const A = [lerp(mx, a[0], k), lerp(my, a[1], k)], B = [lerp(mx, b[0], k), lerp(my, b[1], k)];
  ctx.save(); ctx.lineCap = "round"; ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 4;
  ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 8;
  if (dotted) ctx.setLineDash([2, 12]);
  ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.setLineDash([]);
  for (const [pt, dir] of [[A, 1], [B, -1]]) {
    ctx.save(); ctx.translate(pt[0], pt[1]); ctx.rotate(ang + (dir > 0 ? Math.PI : 0));
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, -9); ctx.lineTo(18, 9); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  if (label && k > 0.6) {
    ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.abs(ang) > Math.PI / 2 ? ang + Math.PI : ang);
    text(ctx, label, 0, -size * 0.8, { size, weight: 900, family, color, stroke: "rgba(6,14,18,0.85)", strokeW: 7, alpha: P((k - 0.6) / 0.4) });
    ctx.restore();
  }
  ctx.restore();
}

/** Thick, drawn-on border line with optional round end caps and "side badges" (e.g. flags either side). */
export function borderLine(ctx, pts, { p = 1, width = 12, color = "#ffffff", casing = "rgba(8,16,20,0.6)", thick = false, caps = true } = {}) {
  if (pts.length < 2 || P(p) <= 0) return;
  const w = thick ? width * 1.5 : width;
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = w + 8; ctx.strokeStyle = casing; strokePartial(ctx, pts, p);
  ctx.lineWidth = w; ctx.strokeStyle = color; strokePartial(ctx, pts, p);
  if (caps) {
    const end = polyAt(pts, polyLen(pts) * P(p));
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(end.x, end.y, w * 0.8, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/** Text that follows a curve (rivers, straits, coasts). pts = polyline in screen px. */
export function curvedLabel(ctx, s, pts, { size = 32, color = "#eaf6ff", stroke = "rgba(6,18,25,0.85)", spacing = 5, p = 1, family = SANS, weight = 800, style = "normal", offset = 0 } = {}) {
  const a = P(p); if (a <= 0 || pts.length < 2) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.font = `${style} ${weight} ${size}px ${family}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const widths = [...s].map((ch) => ctx.measureText(ch).width + spacing), total = widths.reduce((u, v) => u + v, 0), L = polyLen(pts);
  let d = (L - total) / 2;
  [...s].forEach((ch, i) => {
    const m = polyAt(pts, d + widths[i] / 2), nx = -Math.sin(m.a) * offset, ny = Math.cos(m.a) * offset;
    ctx.save(); ctx.translate(m.x + nx, m.y + ny); ctx.rotate(m.a);
    ctx.lineWidth = size * 0.2; ctx.strokeStyle = stroke; ctx.strokeText(ch, 0, 0); ctx.fillStyle = color; ctx.fillText(ch, 0, 0); ctx.restore();
    d += widths[i];
  });
  ctx.restore();
}

/** Country name that "lies on the ground": slightly rotated and foreshortened like it is printed on the map. */
export function groundLabel(ctx, s, x, y, { size = 52, angle = -0.12, color = "#fff", stroke = "rgba(6,18,25,0.7)", squash = 0.78, spacing = 8, p = 1, family = SANS, weight = 900 } = {}) {
  const a = P(p); if (a <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.transform(1, 0, -0.18, squash, 0, 0);
  text(ctx, s, 0, 0, { size, weight, family, color, stroke, strokeW: size * 0.18, spacing, alpha: a });
  ctx.restore();
}

/* ───────────── region fills ───────────── */

/** Diagonal hatching (taramalı dolgu) inside a region, with an optional flat base colour. */
export function hatchFill(ctx, region, { color = "#ffffff", base = null, baseAlpha = 0.9, alpha = 0.32, spacing = 9, lineWidth = 1.6, angle = -Math.PI / 4, px = 1, t = 0, drift = 0 } = {}) {
  const path = combined(region.paths);
  ctx.save();
  if (base) { ctx.globalAlpha = baseAlpha; ctx.fillStyle = base; ctx.fill(path, "evenodd"); }
  ctx.clip(path, "evenodd");
  const v = viewRect(ctx), cx = v.x + v.w / 2, cy = v.y + v.h / 2, R = Math.hypot(v.w, v.h), step = spacing * px;
  ctx.translate(cx, cy); ctx.rotate(angle);
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = lineWidth * px; ctx.beginPath();
  const off = (t * drift * px) % step;
  for (let y = -R + off; y < R; y += step) { ctx.moveTo(-R, y); ctx.lineTo(R, y); }
  ctx.stroke(); ctx.restore();
}

function emblemAt(ctx, kind, cx, cy, r, col) {
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = col; ctx.strokeStyle = col;
  const star = (R, n = 5, inner = 0.4) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? R * inner : R; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); };
  if (kind === "star") star(r);
  else if (kind === "disc") { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); }
  else if (kind === "cross") { ctx.fillRect(-r * 0.18, -r, r * 0.36, r * 2); ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.36); }
  else if (kind === "crescent") { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = "destination-out"; ctx.beginPath(); ctx.arc(r * 0.35, 0, r * 0.82, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = "source-over"; ctx.translate(r * 0.78, 0); star(r * 0.34); }
  ctx.restore();
}

/** Fill a region with a flag-like pattern: coloured bands (h/v) plus an optional emblem; yellow outline. */
export function flagFill(ctx, region, { bands = ["#d52b1e", "#ffffff"], dir = "h", emblem = null, emblemColor = "#ffffff", alpha = 0.92, outline = "#ffd23a", px = 1, p = 1 } = {}) {
  const k = P(p); if (k <= 0) return;
  const path = combined(region.paths), b = region.box;
  ctx.save(); ctx.globalAlpha = alpha * k; ctx.clip(path, "evenodd");
  bands.forEach((c, i) => {
    ctx.fillStyle = c;
    if (dir === "h") ctx.fillRect(b.x - 2, b.y + (b.h * i) / bands.length - 1, b.w + 4, b.h / bands.length + 2);
    else ctx.fillRect(b.x + (b.w * i) / bands.length - 1, b.y - 2, b.w / bands.length + 2, b.h + 4);
  });
  if (emblem) emblemAt(ctx, emblem, b.x + b.w / 2, b.y + b.h / 2, Math.min(b.w, b.h) * 0.2, emblemColor);
  ctx.restore();
  if (outline) { ctx.save(); ctx.globalAlpha = k; ctx.lineJoin = "round"; ctx.lineWidth = 2.4 * px; ctx.strokeStyle = outline; ctx.stroke(path); ctx.restore(); }
}

/** One colour per entity (or one colour per continent). groups: [{ region, color?, alpha? }]. */
export function fillRegions(ctx, groups, { px = 1, alpha = 0.88, outline = "rgba(255,255,255,0.75)", p = 1, stagger = 0.12 } = {}) {
  ctx.save(); ctx.lineJoin = "round";
  groups.forEach((g, i) => {
    const k = P(p * (1 + stagger * groups.length) - i * stagger); if (k <= 0) return;
    const path = combined(g.region.paths);
    ctx.globalAlpha = (g.alpha ?? alpha) * k; ctx.fillStyle = g.color || colorFor(i); ctx.fill(path, "evenodd");
    if (outline) { ctx.globalAlpha = k; ctx.lineWidth = 1.6 * px; ctx.strokeStyle = outline; ctx.stroke(path); }
  });
  ctx.restore();
}

/* procedural relief texture (cached; built once from seeded noise, so it is identical every run) */
const _terrain = new Map();
function terrainTexture(seed, size = 192) {
  const key = `${seed}:${size}`; if (_terrain.has(key)) return _terrain.get(key);
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const c = cv.getContext("2d"), img = c.createImageData(size, size), H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let h = 0, amp = 1, f = 3.2, norm = 0;
    for (let o = 0; o < 4; o++) { h += amp * noise2D((x / size) * f, (y / size) * f, seed + o * 17); norm += amp; amp *= 0.5; f *= 2; }
    H[y * size + x] = h / norm;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, hx = H[y * size + ((x + 1) % size)] - H[y * size + ((x + size - 1) % size)], hy = H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x];
    const shade = clamp(-(hx + hy) * 5.5 + H[i] * 0.55, -1, 1), o = i * 4;
    if (shade >= 0) { img.data[o] = 255; img.data[o + 1] = 244; img.data[o + 2] = 214; img.data[o + 3] = shade * 150; }
    else { img.data[o] = 38; img.data[o + 1] = 26; img.data[o + 2] = 14; img.data[o + 3] = -shade * 170; }
  }
  c.putImageData(img, 0, 0); _terrain.set(key, cv); return cv;
}
/** Procedural relief shading (hill-shade) clipped to a region — "satellite-like" depth without any image files. */
export function terrain(ctx, region, { seed = 7, alpha = 0.55, p = 1, tiles = 1 } = {}) {
  const k = P(p); if (k <= 0) return;
  const tex = terrainTexture(seed), b = region.box, pat = ctx.createPattern(tex, "repeat");
  pat.setTransform(new DOMMatrix().translate(b.x, b.y).scale(b.w / (tex.width * tiles), b.w / (tex.width * tiles)));
  ctx.save(); ctx.clip(combined(region.paths), "evenodd"); ctx.globalAlpha = alpha * k; ctx.fillStyle = pat; ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8); ctx.restore();
}

/* ───────────── badges · icons · characters ───────────── */

/** Waving flag on a pole, tilted slightly: use as a sancak/arma rozeti for a state. */
export function bannerBadge(ctx, x, y, { w = 120, h = 76, bands = ["#d52b1e", "#ffffff"], dir = "h", emblem = null, emblemColor = "#fff", t = 0, p = 1, tilt = -0.08 } = {}) {
  const k = outBack(p); if (P(p) <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(k, k); ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#e9e1cf"; ctx.fillRect(-w / 2 - 6, -h / 2 - 8, 6, h + 70);                 // pole
  ctx.shadowColor = "transparent";
  const step = 3, amp = h * 0.045;
  for (let sx = 0; sx < w; sx += step) {
    const wave = Math.sin(t * 4.2 + sx * 0.07) * amp * (sx / w + 0.2), sh = Math.cos(t * 4.2 + sx * 0.07) * 0.12;
    bands.forEach((c, i) => {
      ctx.fillStyle = c;
      if (dir === "h") ctx.fillRect(-w / 2 + sx, -h / 2 + (h * i) / bands.length + wave, step + 0.6, h / bands.length + 0.6);
      else { const bw = w / bands.length, bi = Math.min(bands.length - 1, Math.floor(sx / bw)); ctx.fillStyle = bands[bi]; ctx.fillRect(-w / 2 + sx, -h / 2 + wave, step + 0.6, h); }
    });
    ctx.fillStyle = sh > 0 ? `rgba(255,255,255,${sh})` : `rgba(0,0,0,${-sh})`; ctx.fillRect(-w / 2 + sx, -h / 2 + wave, step + 0.6, h);
  }
  if (emblem) emblemAt(ctx, emblem, 0, Math.sin(t * 4.2 + (w / 2) * 0.07) * amp * 0.7, h * 0.22, emblemColor);
  ctx.restore();
}

function gearHead(ctx, who, x, y, r) {
  const skin = "#f1c9a0", dark = "#2b2118";
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  if (who === "knight") {
    ctx.fillStyle = "#b9c3cc"; ctx.beginPath(); ctx.arc(x, y - r * 0.1, r * 1.12, Math.PI, 0); ctx.lineTo(x + r * 1.12, y + r * 0.9); ctx.lineTo(x - r * 1.12, y + r * 0.9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(x - r * 0.85, y - r * 0.12, r * 1.7, r * 0.22);
    ctx.fillStyle = "#d62b2b"; ctx.fillRect(x - r * 0.1, y - r * 1.0, r * 0.2, r * 1.8);
  } else if (who === "janissary") {
    ctx.fillStyle = "#f2efe6"; ctx.beginPath(); ctx.moveTo(x - r * 0.9, y - r * 0.2); ctx.lineTo(x - r * 0.7, y - r * 1.9); ctx.lineTo(x + r * 0.7, y - r * 1.9); ctx.lineTo(x + r * 0.9, y - r * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c93a3a"; ctx.fillRect(x - r * 0.95, y - r * 0.55, r * 1.9, r * 0.32);
    ctx.fillStyle = "#f2efe6"; ctx.beginPath(); ctx.moveTo(x - r * 0.7, y - r * 1.9); ctx.quadraticCurveTo(x - r * 1.6, y - r * 1.5, x - r * 1.2, y - r * 0.4); ctx.lineTo(x - r * 0.8, y - r * 0.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(x - r * 0.55, y + r * 0.28, r * 1.1, r * 0.16);
  } else if (who === "sultan" || who === "bilge") {
    ctx.fillStyle = who === "bilge" ? "#e8e2d2" : "#f7f3e6"; ctx.beginPath(); ctx.ellipse(x, y - r * 0.85, r * 1.2, r * 0.8, 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - r * 1.2, y - r * 0.9, r * 2.4, r * 0.5);
    ctx.fillStyle = "#c9a12a"; ctx.beginPath(); ctx.arc(x, y - r * 0.62, r * 0.18, 0, TAU); ctx.fill();
    if (who === "bilge") { ctx.fillStyle = "#f4f1ea"; ctx.beginPath(); ctx.moveTo(x - r * 0.9, y + r * 0.1); ctx.quadraticCurveTo(x, y + r * 2.0, x + r * 0.9, y + r * 0.1); ctx.quadraticCurveTo(x, y + r * 0.7, x - r * 0.9, y + r * 0.1); ctx.fill(); }
    else { ctx.fillStyle = "#2b2118"; ctx.fillRect(x - r * 0.5, y + r * 0.3, r, r * 0.14); }
  } else {                                                                                       // merchant: cap
    ctx.fillStyle = "#3b6ea8"; ctx.beginPath(); ctx.arc(x, y - r * 0.2, r * 1.05, Math.PI, 0); ctx.fill(); ctx.fillRect(x - r * 1.15, y - r * 0.25, r * 2.3, r * 0.3);
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(x - r * 0.35, y + r * 0.1, r * 0.1, 0, TAU); ctx.arc(x + r * 0.35, y + r * 0.1, r * 0.1, 0, TAU); ctx.fill();
  }
  if (who !== "knight") { ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(x - r * 0.35, y + r * 0.05, r * 0.09, 0, TAU); ctx.arc(x + r * 0.35, y + r * 0.05, r * 0.09, 0, TAU); ctx.fill(); }
}

/**
 * Flat vector icon. name: knight | janissary | sultan | merchant | ship | coin | sword | castle | scroll.
 * (x, y) is the centre, `s` the nominal height in px.
 */
export function drawIcon(ctx, name, x, y, s, { color = "#f4ebd4", accent = "#d52b1e", outline = "rgba(6,14,18,0.8)", flip = false, t = 0 } = {}) {
  ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1); ctx.lineJoin = "round"; ctx.lineWidth = Math.max(2, s * 0.06); ctx.strokeStyle = outline;
  const r = s / 2;
  if (["knight", "janissary", "sultan", "merchant", "bilge"].includes(name)) {
    ctx.fillStyle = name === "knight" ? "#dfe6ec" : name === "janissary" ? "#2f5fa8" : name === "sultan" ? "#7b2a4a" : "#6b4a2b";
    ctx.beginPath(); ctx.moveTo(-r * 0.95, r); ctx.quadraticCurveTo(-r * 0.9, r * 0.2, 0, r * 0.15); ctx.quadraticCurveTo(r * 0.9, r * 0.2, r * 0.95, r); ctx.closePath(); ctx.fill(); ctx.stroke();
    gearHead(ctx, name, 0, -r * 0.2, r * 0.5);
  } else if (name === "ship") {
    ctx.translate(0, Math.sin(t * 2.2) * s * 0.03);
    ctx.fillStyle = "#6b4a2b"; ctx.beginPath(); ctx.moveTo(-r, r * 0.25); ctx.lineTo(r, r * 0.25); ctx.lineTo(r * 0.7, r * 0.8); ctx.lineTo(-r * 0.7, r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e9e1cf"; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, r * 0.15); ctx.lineTo(0, r * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -r * 0.2); ctx.lineTo(-r * 0.6, r * 0.15); ctx.lineTo(0, r * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = accent; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.32, -r * 0.88); ctx.lineTo(0, -r * 0.76); ctx.closePath(); ctx.fill();
  } else if (name === "coin") {
    ctx.fillStyle = "#f5c933"; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#a9770d"; ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, TAU); ctx.stroke(); emblemAt(ctx, "star", 0, 0, r * 0.38, "#a9770d");
  } else if (name === "sword") {
    ctx.rotate(-0.78); ctx.fillStyle = "#dfe6ec"; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.14, r * 0.35); ctx.lineTo(-r * 0.14, r * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c9a12a"; ctx.fillRect(-r * 0.4, r * 0.35, r * 0.8, r * 0.14); ctx.fillStyle = "#6b4a2b"; ctx.fillRect(-r * 0.07, r * 0.49, r * 0.14, r * 0.45);
  } else if (name === "castle") {
    ctx.fillStyle = "#b9ad93"; ctx.fillRect(-r * 0.8, -r * 0.2, r * 1.6, r * 1.1); ctx.strokeRect(-r * 0.8, -r * 0.2, r * 1.6, r * 1.1);
    for (const sx of [-r * 0.8, -r * 0.27, r * 0.26]) { ctx.fillRect(sx, -r * 0.5, r * 0.54, r * 0.34); ctx.strokeRect(sx, -r * 0.5, r * 0.54, r * 0.34); }
    ctx.fillStyle = "#3a2d20"; ctx.beginPath(); ctx.arc(0, r * 0.9, r * 0.3, Math.PI, 0); ctx.fill();
  } else if (name === "scroll") {
    ctx.fillStyle = "#f0e2bb"; ctx.fillRect(-r * 0.7, -r * 0.55, r * 1.4, r * 1.1); ctx.strokeRect(-r * 0.7, -r * 0.55, r * 1.4, r * 1.1);
    ctx.fillStyle = "#d9c593"; for (const sx of [-r * 0.7, r * 0.7]) { ctx.beginPath(); ctx.ellipse(sx, 0, r * 0.14, r * 0.62, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
    ctx.strokeStyle = "#8a6d3b"; ctx.lineWidth = 2; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-r * 0.45, i * r * 0.28); ctx.lineTo(r * 0.45, i * r * 0.28); ctx.stroke(); }
  }
  ctx.restore();
}

/** Draw a region's silhouette fitted into a screen-space square (for "country-shaped" badges). */
export function silhouette(ctx, region, x, y, size, { fill = "#f4ebd4", stroke = "rgba(6,14,18,0.8)" } = {}) {
  const b = region.box, sc = size / Math.max(b.w, b.h), path = combined(region.paths);
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
  ctx.fillStyle = fill; ctx.fill(path, "evenodd"); ctx.lineWidth = 3 / sc; ctx.lineJoin = "round"; ctx.strokeStyle = stroke; ctx.stroke(path); ctx.restore();
}

/** Character badge: a plate (optionally country-shaped) with a character icon and a name ribbon. */
export function charBadge(ctx, { x, y, r = 64, icon = "knight", label = "", color = "#f4ebd4", ribbon = "#d52b1e", region = null, p = 1, t = 0, family = SANS } = {}) {
  const k = outBack(p); if (P(p) <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.globalAlpha = P(p * 3);
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  if (region) silhouette(ctx, region, 0, 0, r * 2.6, { fill: color }); else { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); }
  ctx.shadowColor = "transparent";
  drawIcon(ctx, icon, 0, -r * 0.08, r * 1.5, { t });
  if (label) {
    ctx.font = `900 ${r * 0.34}px ${family}`; const w = ctx.measureText(label).width + r * 0.7, h = r * 0.52, yy = r * 0.78;
    ctx.fillStyle = ribbon; ctx.beginPath(); ctx.roundRect(-w / 2, yy - h / 2, w, h, h * 0.25); ctx.fill();
    text(ctx, label, 0, yy + 1, { size: r * 0.34, weight: 900, family, color: "#fff", spacing: 2 });
  }
  ctx.restore();
}

/** A small cartoon narrator (bilge / janissary / sultan / merchant / knight) that bobs and "talks" in a bubble. */
export function narrator(ctx, { x, y, who = "bilge", size = 150, t = 0, line = "", p = 1, family = SANS, flip = false } = {}) {
  const k = outBack(p); if (P(p) <= 0) return;
  ctx.save(); ctx.translate(x, y + Math.sin(t * 2.6) * size * 0.015); ctx.scale(flip ? -k : k, k); ctx.lineJoin = "round";
  const robe = { bilge: "#2f5fa8", janissary: "#2f5fa8", sultan: "#7b2a4a", merchant: "#6b4a2b", knight: "#b9c3cc" }[who] || "#2f5fa8", s = size;
  ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  ctx.fillStyle = robe; ctx.strokeStyle = "rgba(6,14,18,0.85)"; ctx.lineWidth = Math.max(2, s * 0.035);
  ctx.beginPath(); ctx.moveTo(-s * 0.36, 0); ctx.quadraticCurveTo(-s * 0.4, -s * 0.5, -s * 0.16, -s * 0.62); ctx.lineTo(s * 0.16, -s * 0.62); ctx.quadraticCurveTo(s * 0.4, -s * 0.5, s * 0.36, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#c9a12a"; ctx.fillRect(-s * 0.37, -s * 0.28, s * 0.74, s * 0.05);                // sash
  gearHead(ctx, who, 0, -s * 0.82, s * 0.2);
  const wave = Math.sin(t * 5) * 0.18;                                                                // arm with scroll
  ctx.save(); ctx.translate(s * 0.3, -s * 0.42); ctx.rotate(-0.5 + wave); ctx.fillStyle = robe; ctx.fillRect(0, -s * 0.05, s * 0.28, s * 0.1); ctx.stroke(); ctx.restore();
  drawIcon(ctx, "scroll", s * 0.56, -s * 0.5 + Math.sin(t * 5) * s * 0.02, s * 0.22, { t });
  ctx.restore();
  if (line && P(p) > 0.5) {
    ctx.save(); ctx.translate(x, y);
    ctx.font = `800 ${size * 0.15}px ${family}`; const w = ctx.measureText(line).width + size * 0.3, h = size * 0.28, bx = (flip ? -1 : 1) * size * 0.2 - w / 2 + (flip ? -w * 0.35 : w * 0.35), by = -size * 1.62;
    ctx.globalAlpha = P((p - 0.5) / 0.3); ctx.fillStyle = "#fffdf5"; ctx.strokeStyle = "rgba(6,14,18,0.85)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(bx, by, w, h, h * 0.3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx + w * 0.2, by + h); ctx.lineTo(bx + w * 0.12, by + h + size * 0.12); ctx.lineTo(bx + w * 0.32, by + h); ctx.fill(); ctx.stroke();
    text(ctx, line, bx + w / 2, by + h / 2 + 1, { size: size * 0.15, weight: 800, family, color: "#1b2830" });
    ctx.restore();
  }
}

/* ───────────── callouts: arrow · sticky ───────────── */

/** Bold animated arrow a→b (straight or curved via `bend`), head pops at the end. */
export function arrow(ctx, a, b, { p = 1, t = 0, color = "#ffffff", width = 11, bend = 0, head = 34 } = {}) {
  const k = outCubic(p); if (k <= 0) return;
  const pts = bend ? curvePts(a, b, bend) : [a, b], L = polyLen(pts), end = polyAt(pts, L * k);
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 10;
  const trim = Math.max(0, L * k - head * 0.7), shaft = [];
  for (let d = 0; d <= trim; d += Math.max(4, trim / 40)) { const m = polyAt(pts, d); shaft.push([m.x, m.y]); }
  if (shaft.length > 1) { ctx.lineWidth = width; ctx.strokeStyle = color; strokePartial(ctx, shaft, 1); }
  const bob = 1 + 0.08 * Math.sin(t * 7) * smoothstep(0.9, 1, k);
  ctx.translate(end.x, end.y); ctx.rotate(end.a); ctx.scale(bob, bob); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(head * 0.3, 0); ctx.lineTo(-head * 0.7, -head * 0.55); ctx.lineTo(-head * 0.45, 0); ctx.lineTo(-head * 0.7, head * 0.55); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** Sticky-note label with a strip of tape ("KÂĞIT ÜSTÜNDE", "EN AZ"). */
export function sticky(ctx, s, x, y, { p = 1, color = "#ffe14a", ink = "#2a2208", angle = -0.05, size = 30, family = SANS } = {}) {
  const k = outBack(p); if (P(p) <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(k, k);
  ctx.font = `900 ${size}px ${family}`; const w = ctx.measureText(s).width + size * 1.1, h = size * 1.7;
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
  ctx.fillStyle = color; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(0,0,0,0.08)"; ctx.fillRect(-w / 2, h / 2 - size * 0.35, w, size * 0.35);
  ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fillRect(-size * 0.8, -h / 2 - size * 0.22, size * 1.6, size * 0.5);          // tape
  text(ctx, s, 0, 2, { size, weight: 900, family, color: ink });
  ctx.restore();
}

/* ───────────── travelling routes ───────────── */

/** Dotted route with an icon (ship by default) travelling along it. pts in screen px. */
export function shipRoute(ctx, pts, { p = 1, t = 0, icon = "ship", color = "#ffffff", size = 64, gap = 18 } = {}) {
  if (pts.length < 2 || P(p) <= 0) return;
  ctx.save(); ctx.lineCap = "round"; ctx.lineWidth = 7; ctx.strokeStyle = color; ctx.setLineDash([0.1, gap]); ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 6;
  strokePartial(ctx, pts, p); ctx.restore();
  const m = polyAt(pts, polyLen(pts) * P(p));
  drawIcon(ctx, icon, m.x, m.y - size * 0.15, size, { flip: Math.cos(m.a) < 0, t });
}

/** Curved "flight" arc between two points with a travelling icon (envoy / coin / scroll). a, b in screen px. */
export function flightArc(ctx, a, b, { p = 1, t = 0, bend = 0.28, icon = "scroll", color = "#fff", size = 56, ring = true } = {}) {
  const k = P(p); if (k <= 0) return;
  const pts = curvePts(a, b, bend);
  ctx.save(); ctx.lineCap = "round"; ctx.lineWidth = 5; ctx.strokeStyle = withAlpha(color, 0.9); ctx.setLineDash([2, 13]); strokePartial(ctx, pts, k); ctx.restore();
  const m = polyAt(pts, polyLen(pts) * k), lift = Math.sin(k * Math.PI);
  drawIcon(ctx, icon, m.x, m.y, size * (1 + 0.25 * lift), { t });
  if (ring && k >= 1) {
    const u = (t * 1.2) % 1; ctx.save(); ctx.globalAlpha = 1 - u; ctx.lineWidth = 4; ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(b[0], b[1], 14 + u * 40, 0, TAU); ctx.stroke(); ctx.restore();
  }
}

/* ───────────── atmosphere: clouds ───────────── */

/** Deterministic drifting clouds across the frame (seeded). W/H = canvas size in px. */
export function cloudLayer(ctx, { W, H, t = 0, count = 7, seed = 11, alpha = 0.85, wind = 22, scale = 1, area = [0, 0, 1, 1] } = {}) {
  const rng = createRng(seed), [ax, ay, aw, ah] = area;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const bx = rng() * (W + 400), by = (ay + rng() * ah) * H, sp = 0.6 + rng() * 0.8, sz = (70 + rng() * 90) * scale, puffs = 4 + Math.floor(rng() * 3), ph = rng() * TAU;
    const x = ((bx + t * wind * sp) % (W + 400)) - 200 + ax * W, y = by + Math.sin(t * 0.5 + ph) * 6;
    ctx.globalAlpha = alpha * smoothstep(-0.2, 0.15, (x + 200) / (W + 400)) * smoothstep(1.2, 0.85, (x + 200) / (W + 400)) * (0.55 + 0.45 * rng());
    for (let j = 0; j < puffs; j++) {
      const px2 = x + (j - puffs / 2) * sz * 0.55, py = y + Math.sin(j * 1.7 + ph) * sz * 0.16, r = sz * (0.42 + 0.18 * Math.sin(j * 2.3 + ph));
      const g = ctx.createRadialGradient(px2, py - r * 0.2, r * 0.1, px2, py, r);
      g.addColorStop(0, "rgba(255,255,255,0.98)"); g.addColorStop(0.7, "rgba(238,244,250,0.7)"); g.addColorStop(1, "rgba(220,232,244,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px2, py, r, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

/* ───────────── editing rhythm: cuts ───────────── */

/** Which shot are we in? cuts = ascending start times. Returns { i, local, dur, u } (u = 0..1 within the shot). */
export function shotAt(t, cuts, end = Infinity) {
  let i = 0; for (let k = 0; k < cuts.length; k++) if (t >= cuts[k]) i = k;
  const a = cuts[i], b = i + 1 < cuts.length ? cuts[i + 1] : end, dur = b - a;
  return { i, local: t - a, dur, u: Number.isFinite(dur) ? clamp((t - a) / dur, 0, 1) : 0 };
}
/** Quick zoom "punch" that decays right after a cut: multiply your camera scale by this. */
export function punchZoom(local, { amount = 0.07, decay = 5 } = {}) { return 1 + amount * Math.exp(-Math.max(0, local) * decay); }
/** White/colour flash on the cut frame. */
export function cutFlash(ctx, W, H, local, { color = "#ffffff", dur = 0.16, peak = 0.5 } = {}) {
  const a = (1 - clamp(local / dur, 0, 1)) * peak; if (a <= 0.01 || local < 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore();
}
