/**
 * mapfx-hooks — opening-hook patterns for map films, distilled from ten reference shorts.
 *
 * A hook is the first 3–6 s: one visual idea that makes the question impossible to scroll past. Each pattern below is
 * a pure function of local time `l` (seconds since the hook started): same `l` → same frame. Pick one by topic with
 * `pickHook(text)`; every pattern is geography-agnostic (positions come in as lon/lat, regions as `regionOf(...)`).
 *
 *   const env = { ctx, st, scr: (lon, lat) => [x, y], sw: (wx, wy) => [x, y], world: (fn) => fn(px) inside the map transform };
 *   hooks.impossible(env, t - t0, { route, breakAt });
 *
 * Words are drawn with `st.drawText`, so `readcheck` still verifies them. Camera moves belong to mapcam.js, sounds to
 * mapfx-sfx.js (`hook_<name>` entries).
 */
import { clamp, lerp, smoothstep, smootherstep, withAlpha } from "./motion.js";
import * as fx from "./mapfx.js";

const S = smoothstep, E = smootherstep, TAU = Math.PI * 2;
const SANS = '"Helvetica Neue", Arial, sans-serif', HEAVY = '"Arial Black", "Helvetica Neue", Arial, sans-serif', MONO = '"SFMono-Regular", Menlo, "Courier New", monospace';
const GOLD = "#ffd23a", RED = "#ff3b2f", PAPER = "#f4ebd4", INK = "#14242a";

/* ───────────── registry: which pattern for which kind of topic ───────────── */
export const HOOKS = {
  impossible:  { tr: "İmkânsız: yol / geçit kesilir",        dur: 5.0, cam: "dive",     tags: ["imkansız", "imkânsız", "geçilemez", "geçit", "yol", "engel", "asla", "kapalı", "boğaz", "impossible", "cannot", "road", "blocked", "strait"] },
  spotlight:   { tr: "Garip olan: ülke ışık altında",        dur: 4.5, cam: "reveal",   tags: ["garip", "tuhaf", "sıradışı", "ilginç", "enklav", "strange", "weird", "odd", "unusual", "exclave", "border", "sınır"] },
  splitStat:   { tr: "İstatistik: iki parçaya bölünen nüfus", dur: 5.0, cam: "reveal",   tags: ["yüzde", "%", "nüfus", "oran", "yaşıyor", "percent", "population", "live", "share"] },
  closeness:   { tr: "Yakınlık: iki yer arası şaşırtıcı yakın", dur: 5.0, cam: "dive",   tags: ["yakın", "kilometre", "km", "mil", "mesafe", "arası", "komşu", "closer", "distance", "apart", "miles"] },
  crowd:       { tr: "İstisna: herkes yanarken tek ülke",     dur: 5.0, cam: "pullBack", tags: ["savaş", "yanarken", "istisna", "hariç", "tarafsız", "war", "spared", "neutral", "only country", "except"] },
  whatIf:      { tr: "Ya olsaydı: sil tuşu",                  dur: 4.5, cam: "pullBack", tags: ["ya", "olsaydı", "olmasaydı", "olmasa", "ne olurdu", "silinse", "silseydi", "kaldırılsa", "what if", "deleted", "removed", "scenario", "senaryo"] },
  counter:     { tr: "Sayaç: yıllar ve herkesin hedefi",      dur: 5.0, cam: "dive",     tags: ["yıl", "yıldır", "boyunca", "asır", "yüzyıl", "years", "century", "kuşatma", "saldır", "siege", "everyone"] },
  titleCard:   { tr: "Soru kartı: başlık + soru rozeti",      dur: 4.5, cam: "pullBack", tags: ["kaç", "bugün", "how many", "hangi", "kim", "which", "today", "ülke", "toprak", "imparatorluk", "empire"] },
  zoomNowhere: { tr: "Zoom: boşluğa bak, küçük nokta ortaya çıkar", dur: 5.5, cam: "dive", tags: ["ada", "okyanus", "uzak", "küçük", "ıssız", "nerede", "island", "remote", "tiny", "where", "ocean", "micro"] },
};

const norm = (s) => s.toLocaleLowerCase("tr-TR");
/** Tag match on word boundaries: multi-word tags by substring, short tags (≤3 letters) as whole words, others as word prefixes. */
function hit(q, tokens, tag) {
  const w = norm(tag);
  return w.includes(" ") ? q.includes(w) : w.length <= 3 ? tokens.includes(w) : tokens.some((t) => t.startsWith(w));
}
/** Ranked hook suggestions for a topic line (Turkish or English): [{ id, score }]. Falls back to titleCard. */
export function pickHook(text) {
  const q = norm(text), tokens = q.replace(/['’]\p{L}+/gu, "").split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
  const out = Object.entries(HOOKS).map(([id, h]) => ({ id, score: h.tags.reduce((n, w) => n + (hit(q, tokens, w) ? 1 + (w.length > 4 ? 0.5 : 0) : 0), 0) }))
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  return out.length ? out : [{ id: "titleCard", score: 0 }];
}

/* ───────────── small drawing helpers ───────────── */
function person(ctx, x, y, s, color) {              // pictogram figure, (x, y) = feet centre
  ctx.save(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y - s * 0.86, s * 0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x - s * 0.24, y - s * 0.62, s * 0.48, s * 0.4, s * 0.12); ctx.fill();
  ctx.fillRect(x - s * 0.17, y - s * 0.28, s * 0.14, s * 0.28); ctx.fillRect(x + s * 0.03, y - s * 0.28, s * 0.14, s * 0.28); ctx.restore();
}
/** Row(s) of `n` figures, the first `filled` in colour, the rest ghosted. */
export function people(ctx, x, y, { n = 10, filled = 5, color = "#7be0ff", size = 46, perRow = 10, alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha = alpha;
  const rows = Math.ceil(n / perRow), w = Math.min(n, perRow) * size * 0.62;
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / perRow), c = i % perRow;
    person(ctx, x - w / 2 + (c + 0.5) * size * 0.62, y + r * size * 1.05, size, i < filled ? color : "rgba(244,235,212,0.28)");
  }
  ctx.restore(); return rows;
}
export function flame(ctx, x, y, s, t, seed = 0) {
  const fl = 1 + 0.18 * Math.sin(t * 9 + seed * 3.1) + 0.1 * Math.sin(t * 14 + seed);
  ctx.save(); ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, -s * 0.5, 0, 0, -s * 0.5, s * 1.3); g.addColorStop(0, "rgba(255,170,40,0.55)"); g.addColorStop(1, "rgba(255,120,20,0)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -s * 0.5, s * 1.3, 0, TAU); ctx.fill();
  for (const [k, col] of [[1, "#ff6a1a"], [0.62, "#ffb62e"], [0.3, "#fff1a8"]]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(s * 0.5 * k, -s * 0.2, s * 0.42 * k, -s * 0.8 * k * fl, 0, -s * 1.3 * k * fl);
    ctx.bezierCurveTo(-s * 0.42 * k, -s * 0.8 * k * fl, -s * 0.5 * k, -s * 0.2, 0, 0); ctx.fill();
  }
  ctx.restore();
}
/** Caption line where chosen words are highlighted: parts = [["Neden ", 0], ["%80", 1], [" burada?", 0]]. */
export function keywordLine(st, parts, cx, y, { size = 44, color = "#ffffff", hl = "#ffe14a", alpha = 1, weight = 800, family = SANS } = {}) {
  const c = st.ctx; c.save(); c.font = `${weight} ${size}px ${family}`;
  const ws = parts.map(([s]) => c.measureText(s).width), total = ws.reduce((a, b) => a + b, 0); c.restore();
  let x = cx - total / 2;
  parts.forEach(([s, h], i) => { st.drawText(s, x, y, { size, weight, family, color: h ? hl : color, align: "left", baseline: "middle", alpha, strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 6, role: "headline" }); x += ws[i]; });
}
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");        // 1923 → "1.923"

/* ───────────── the nine patterns ───────────── */

/** 1. Impossible — a dashed route runs, then a red X slams in where it can't continue (Darién-style). */
export function impossible(env, l, { route, breakAt, beyond = [], color = GOLD, size = 76 }) {
  const { ctx, scr } = env, pts = route.map(([a, b]) => scr(a, b));
  if (beyond.length) fx.flowRoute(ctx, [scr(...breakAt), ...beyond.map(([a, b]) => scr(a, b))], { p: E(1.9, 3.0, l) * 0.85, t: l, color: "rgba(255,210,58,0.45)", width: 6, glow: 6, dash: [14, 22] });
  fx.flowRoute(ctx, pts, { p: E(0.2, 1.8, l), t: l, color, width: 9, dash: [22, 26] });
  const [x, y] = scr(...breakAt);
  fx.hookX(ctx, { x, y, p: S(1.8, 2.1, l), t: l - 1.8, size });
}

/** 2. Spotlight — dim the world, hatch the odd country, a red warning line with an arrow ("görünüşe göre değil"). */
export function spotlight(env, l, { region, line1 = "GÖRÜNDÜĞÜ GİBİ", line2 = "DEĞİL", color = "#e8743b" }) {
  const { ctx, st, sw, world } = env;
  world((px) => {
    fx.dimOutside(ctx, region, { p: S(0.1, 0.8, l), alpha: 0.6, px, rim: "#ffffff" });
    ctx.save(); ctx.globalAlpha = S(0.3, 1.1, l); fx.hatchFill(ctx, region, { base: color, baseAlpha: 0.78, color: "#fff", alpha: 0.4, spacing: 9, px, t: l, drift: 6 }); ctx.restore();
    fx.glowRegion(ctx, region, { p: S(0.4, 1.2, l), color: "#ffb25a", px, fill: 0, t: l });
  });
  const [cx, top] = sw(region.cx, region.box.y), [, cy] = sw(region.cx, region.cy), p = st.isPortrait;
  const ny = clamp(top - (p ? 190 : 130), st.safe.top + (p ? 230 : 120), st.safe.bottom - 330), a = S(1.3, 1.7, l), s = p ? 64 : 52;
  for (const [txt, dy, col] of [[line1, 0, RED], [line2, s * 0.95, "#fff"]]) st.drawText(txt, cx, ny + dy + (1 - E(1.3, 1.9, l)) * 24, { size: s, weight: 900, family: HEAVY, color: col, align: "center", baseline: "middle", alpha: a, shadowBlur: col === RED ? 26 : 0, shadowColor: "rgba(255,40,40,0.8)", strokeColor: "rgba(6,18,25,0.7)", strokeWidth: 6, maxWidth: st.safe.w, role: "headline" });
  fx.arrow(ctx, [cx, ny + s * 1.7], [cx, Math.max(ny + s * 2.6, Math.min(cy, top + 40))], { p: E(1.7, 2.3, l), t: l, color: "#fff", width: 8, head: 28, bend: 0.1 });
}

/** 3. Split stat — a glowing dividing line, two pictogram crowds, percentages that count up. */
export function splitStat(env, l, { line, a, b, lineColor = "#6cb4ff" }) {
  const { ctx, st, scr } = env, p = st.isPortrait;
  fx.flowRoute(ctx, line.map(([x, y]) => scr(x, y)), { p: E(0, 1.4, l), t: l, color: lineColor, width: p ? 8 : 6, glow: 26 });
  for (const [side, d0] of [[a, 1.2], [b, 1.7]]) {
    const [x, y] = scr(...side.at), al = S(d0, d0 + 0.4, l), pct = side.pct * E(d0, d0 + 1.3, l), size = p ? 40 : 34;
    st.drawText(`%${Math.round(pct)}`, x, y - size * 2.5, { size: p ? 92 : 78, weight: 900, family: HEAVY, color: side.color, align: "center", baseline: "middle", alpha: al, strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 8, shadowBlur: 24, shadowColor: withAlpha(side.color, 0.7), role: "headline" });
    people(ctx, x, y, { n: 10, filled: Math.round((side.pct / 100) * 10), color: side.color, size, alpha: al });
    if (side.label) st.drawText(side.label, x, y + size * 1.35, { size: p ? 28 : 24, weight: 800, family: SANS, color: PAPER, align: "center", baseline: "middle", alpha: al, strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 5, maxWidth: st.safe.w * 0.5, role: "body" });
  }
}

/** 4. Closeness — two flag badges, a laser between them, the distance measured. */
export function closeness(env, l, { a, b, label, laser = "#ff4fd8" }) {
  const { ctx, st, scr } = env, p = st.isPortrait, A = scr(a.lon, a.lat), B = scr(b.lon, b.lat);
  const dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, off = p ? 190 : 160;
  for (const [pt, who, sgn, t0] of [[A, a, -1, 0.2], [B, b, 1, 0.5]]) {
    const bx = pt[0] + sgn * ux * off, by = pt[1] + sgn * uy * off, al = S(t0, t0 + 0.4, l);
    ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pt[0], pt[1]); ctx.lineTo(bx, by); ctx.stroke(); ctx.restore();
    fx.bannerBadge(ctx, bx, by, { w: p ? 170 : 140, h: p ? 108 : 90, bands: who.bands, dir: who.dir || "h", emblem: who.emblem || null, t: l, p: E(t0, t0 + 0.5, l) });
    if (who.name) st.drawText(who.name, bx, by + (p ? 84 : 72), { size: p ? 30 : 26, weight: 900, family: SANS, color: PAPER, align: "center", baseline: "middle", alpha: al, strokeColor: "rgba(6,18,25,0.9)", strokeWidth: 6, role: "map" });
  }
  fx.flowRoute(ctx, [A, B], { p: E(0.9, 1.7, l), t: l, color: laser, width: 6, glow: 22 });
  fx.measure(ctx, [A[0], A[1] - (p ? 60 : 50)], [B[0], B[1] - (p ? 60 : 50)], { p: E(1.7, 2.3, l), label, size: p ? 44 : 36 });
}

/** 5. Crowd + exception — a whole region burns, one country stays green. */
export function crowd(env, l, { region, fires, exception, label, title, accent = "#4be08a" }) {
  const { ctx, st, scr, world } = env;
  world((px) => {
    ctx.save(); ctx.globalAlpha = 0.82 * S(0, 1.0, l); ctx.fillStyle = "#7a1410"; for (const q of region.paths) ctx.fill(q, "evenodd"); ctx.restore();
    ctx.save(); ctx.globalAlpha = S(0.3, 1.2, l); fx.hatchFill(ctx, region, { color: "#ff5b3a", alpha: 0.3, spacing: 7, px, t: l, drift: 4 }); ctx.restore();
    ctx.save(); ctx.globalAlpha = S(1.6, 2.2, l); ctx.fillStyle = accent; for (const q of exception.paths) ctx.fill(q, "evenodd"); ctx.restore();
    fx.glowRegion(ctx, exception, { p: S(1.6, 2.4, l), color: accent, px, fill: 0.1, t: l });
  });
  fires.forEach(([lo, la], i) => { const al = S(0.5 + i * 0.07, 0.8 + i * 0.07, l); if (al > 0.01) { const [x, y] = scr(lo, la); ctx.save(); ctx.globalAlpha = al; flame(ctx, x, y, st.isPortrait ? 34 : 28, l, i); ctx.restore(); } });
  if (title) st.drawText(title, st.W / 2, st.safe.top + (st.isPortrait ? 250 : 130), { size: st.isPortrait ? 66 : 54, weight: 900, family: HEAVY, color: "#fff", align: "center", baseline: "middle", alpha: S(0.1, 0.5, l), strokeColor: "rgba(60,8,4,0.9)", strokeWidth: 9, shadowBlur: 30, shadowColor: "rgba(255,80,30,0.7)", maxWidth: st.safe.w, role: "headline" });
  if (label) { const [x, y] = scr(...label.at); st.drawText(label.text, x, y, { size: st.isPortrait ? 36 : 30, weight: 900, family: SANS, color: "#fff", align: "center", baseline: "middle", alpha: S(2.0, 2.4, l), strokeColor: "rgba(4,40,20,0.95)", strokeWidth: 8, role: "map" }); }
}

/** 6. What if — a DELETE key is pressed; returns { p } = how deleted the world is (0‥1) for the caller's map. */
export function whatIf(env, l, { label = "DELETE", y = null } = {}) {
  const { ctx, st } = env, p = st.isPortrait, w = p ? 420 : 340, h = p ? 150 : 120, x = st.W / 2 - w / 2, ky = y ?? (p ? st.H * 0.3 : st.H * 0.3);
  const press = S(0.9, 1.05, l) * (1 - S(1.15, 1.45, l)), al = S(0.0, 0.4, l) * (1 - S(3.8, 4.4, l)), rise = (1 - E(0, 0.5, l)) * -60;
  ctx.save(); ctx.globalAlpha = al; ctx.translate(0, rise + press * 14);
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 14 - press * 8;
  const g = ctx.createLinearGradient(0, ky, 0, ky + h); g.addColorStop(0, "#f3f4f5"); g.addColorStop(1, "#b9bdc2");
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, ky, w, h, 20); ctx.fill(); ctx.shadowColor = "transparent";
  ctx.lineWidth = 4; ctx.strokeStyle = "rgba(20,30,40,0.55)"; ctx.stroke(); ctx.restore();
  st.drawText(label, st.W / 2 + 22, ky + h / 2 + 4 + rise + press * 14, { size: p ? 56 : 46, weight: 900, family: SANS, color: "#1d2630", align: "center", baseline: "middle", alpha: al, role: "headline" });
  ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = "#d8362b"; ctx.beginPath(); ctx.arc(x + (p ? 70 : 58), ky + h / 2 + rise + press * 14, p ? 26 : 22, 0, TAU); ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.lineCap = "round"; const r = p ? 10 : 8, cx = x + (p ? 70 : 58), cy = ky + h / 2 + rise + press * 14;
  ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke(); ctx.restore();
  if (l > 1.05 && l < 1.9) { const q = (l - 1.05) / 0.85; ctx.save(); ctx.globalAlpha = (1 - q) * 0.6; ctx.strokeStyle = "#fff"; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(st.W / 2, ky + h + 20, w / 2 + q * 140, 30 + q * 50, 0, 0, TAU); ctx.stroke(); ctx.restore(); }
  return { p: whatIfProgress(l) };
}
/** How deleted the world is at local time l (0‥1) — call it before drawing the map so the map can fade first. */
export const whatIfProgress = (l) => E(1.1, 2.7, l);

/** 7. Counter — a number counts up while arrows close in on the target from every side. */
export function counter(env, l, { at, from = 0, to = 2000, unit = "YIL", note = "", color = "#ffe14a", arrows = 8, ring = 230 }) {
  const { ctx, st, scr } = env, [x, y] = scr(...at), p = st.isPortrait, v = lerp(from, to, E(0.3, 2.6, l));
  ctx.save(); ctx.strokeStyle = withAlpha("#ffffff", 0.9 * S(0.3, 0.7, l)); ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 34 + 6 * Math.sin(l * 4), 0, TAU); ctx.stroke(); ctx.restore();
  for (let i = 0; i < arrows; i++) {
    const a = (i / arrows) * TAU + 0.4, d0 = 1.4 + i * 0.1, q = E(d0, d0 + 0.9, l), pulse = 0.5 + 0.5 * Math.sin(l * 5 - i), r1 = ring * (p ? 1 : 0.8) * (1 - q * 0.55) + 24, r2 = r1 - 56;
    if (q <= 0) continue;
    fx.arrow(ctx, [x + Math.cos(a) * r1, y + Math.sin(a) * r1], [x + Math.cos(a) * Math.max(r2, 46), y + Math.sin(a) * Math.max(r2, 46)], { p: 1, t: l, color: "#fff", width: 7 + pulse * 2, head: 22 });
  }
  const ty = y - (p ? 270 : 210), al = S(0.1, 0.5, l);
  st.drawText(fmt(v), x - (p ? 10 : 0), ty, { size: p ? 118 : 96, weight: 900, family: HEAVY, color, align: "right", baseline: "middle", alpha: al, strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 9, shadowBlur: 26, shadowColor: "rgba(6,18,25,0.9)", role: "headline" });
  st.drawText(unit.toLowerCase(), x + 14, ty + (p ? 20 : 16), { size: p ? 56 : 46, weight: 700, family: SANS, color: "#fff", align: "left", baseline: "middle", alpha: al, strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 7, role: "headline" });
  if (note) st.drawText(note, x, ty + (p ? 96 : 80), { size: p ? 34 : 28, weight: 800, family: SANS, color: "#fff", align: "center", baseline: "middle", alpha: S(1.0, 1.4, l), strokeColor: "rgba(6,18,25,0.85)", strokeWidth: 6, maxWidth: st.safe.w, role: "body" });
}

/** 8. Title card — a two-line headline (white band + red ribbon), a "?" counter badge and a cartoon narrator. */
export function titleCard(env, l, { line1, line2, badge = "ÜLKE", who = "sultan", narratorLine = "", y = null }) {
  const { ctx, st } = env, p = st.isPortrait, cx = st.W / 2, ty = y ?? st.safe.top + (p ? 190 : 100), a = S(0, 0.35, l), rise = (1 - E(0, 0.5, l)) * -50, fs = p ? 62 : 50;
  const band = (txt, yy, fill, col, d) => {
    ctx.save(); ctx.globalAlpha = S(d, d + 0.3, l); ctx.translate(0, rise); ctx.font = `900 ${fs}px ${HEAVY}`;
    const w = Math.min(st.safe.w - (p ? 130 : 200), ctx.measureText(txt).width + 70), x = cx - w / 2 - (p ? 40 : 60);
    ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8; ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, yy, w, fs + 34, 12); ctx.fill();
    ctx.shadowColor = "transparent"; ctx.lineWidth = 4; ctx.strokeStyle = "rgba(20,36,42,0.9)"; ctx.stroke(); ctx.restore();
    st.drawText(txt, x + w / 2, yy + (fs + 34) / 2 + rise, { size: fs, weight: 900, family: HEAVY, color: col, align: "center", baseline: "middle", alpha: S(d, d + 0.3, l), maxWidth: w - 40, role: "headline" });
  };
  band(line1, ty, "rgba(250,243,225,0.97)", INK, 0.0); band(line2, ty + fs + 54, "#c8281c", "#fff", 0.25);
  const bx = st.safe.right - (p ? 50 : 70), by = ty + fs + (p ? 40 : 30), pop = 1 + 0.18 * Math.exp(-Math.max(0, l - 0.6) * 7) * Math.cos(Math.max(0, l - 0.6) * 18);
  ctx.save(); ctx.globalAlpha = S(0.5, 0.8, l); ctx.translate(bx, by); ctx.scale(pop, pop); ctx.fillStyle = "#faf3e1"; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(-38, -38, 76, 76, 14); ctx.fill(); ctx.stroke(); ctx.restore();
  st.drawText("?", bx, by - 2, { size: 62, weight: 900, family: HEAVY, color: INK, align: "center", baseline: "middle", alpha: S(0.5, 0.8, l), role: "headline", decorative: true });
  st.drawText(badge, bx, by + 54, { size: 20, weight: 800, family: MONO, color: "#fff", align: "center", baseline: "middle", alpha: S(0.6, 0.9, l), strokeColor: "rgba(6,18,25,0.9)", strokeWidth: 5, role: "kicker" });
  fx.narrator(ctx, { x: st.safe.left + (p ? 150 : 170), y: st.safe.bottom - (p ? 360 : 260), who, size: p ? 210 : 190, t: l, line: narratorLine, p: E(0.8, 1.4, l) });
}

/** 9. Zoom to nowhere — an arrow into empty space, "BURADA?", then the tiny dot answers. Pair it with a mapcam dive. */
export function zoomNowhere(env, l, { at, name, hint = "BURADA?", from = [-1, -1] }) {
  const { ctx, st, scr } = env, [x, y] = scr(...at), p = st.isPortrait, len = p ? 240 : 190;
  const ax = x + from[0] * len * 0.6, ay = y + from[1] * len, arrowP = E(0.1, 0.8, l) * (1 - S(2.4, 2.9, l));
  if (arrowP > 0.01) {
    fx.arrow(ctx, [ax, ay], [x, y - 14], { p: arrowP, t: l, color: "#fff", width: 7, head: 26, bend: 0 });
    st.drawText(hint, ax, ay - 40, { size: p ? 54 : 44, weight: 900, family: HEAVY, color: "#ffe14a", align: "center", baseline: "middle", alpha: S(0.3, 0.7, l) * (1 - S(2.4, 2.9, l)), strokeColor: "rgba(6,18,25,0.9)", strokeWidth: 8, shadowBlur: 20, shadowColor: "rgba(255,225,74,0.7)", role: "headline" });
  }
  const q = E(2.6, 3.4, l);
  if (q > 0.01) {
    for (let i = 0; i < 2; i++) { const k = ((l - 2.6 - i * 0.5) * 0.8) % 1; if (l > 2.6 + i * 0.5 && k >= 0) { ctx.save(); ctx.globalAlpha = (1 - k) * 0.8 * q; ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 18 + k * 90, 0, TAU); ctx.stroke(); ctx.restore(); } }
    ctx.save(); ctx.globalAlpha = q; ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 13, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
    st.drawText(name, x, y - (p ? 86 : 70), { size: p ? 58 : 48, weight: 900, family: HEAVY, color: "#fff", align: "center", baseline: "middle", alpha: S(3.0, 3.5, l), strokeColor: "rgba(6,18,25,0.9)", strokeWidth: 9, shadowBlur: 22, shadowColor: "rgba(6,18,25,0.9)", role: "headline" });
  }
}

export const hooks = { impossible, spotlight, splitStat, closeness, crowd, whatIf, counter, titleCard, zoomNowhere };
