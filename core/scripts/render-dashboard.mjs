#!/usr/bin/env node
/**
 * explainer-video · core/scripts/render-dashboard.mjs
 * Live render control panel: runs the full film pipeline (QA → TTS → mix → frames → mux)
 * and serves a real-time HTML dashboard (countdown, ETA, fps, stage checklist, live frame preview).
 *
 *   node core/scripts/render-dashboard.mjs <style-or-html> --aspect 9:16 --out out/film.mp4 [--port 8765] [--host 127.0.0.1]
 *
 * Endpoints: /  (panel)   /events  (Server-Sent Events)   /state.json   /preview.jpg
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCompleteFilm } from "../build-film.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (f, d = null) => { const i = args.indexOf(f); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
if (!args.length || args.includes("--help")) {
  console.log("Usage: node core/scripts/render-dashboard.mjs <style-or-html> --out <film.mp4> [--aspect 9:16|16:9] [--fps 30] [--poster p.webp] [--no-voice] [--port 8765] [--host 127.0.0.1] [--linger 120]");
  process.exit(0);
}
const target = args[0], aspect = opt("--aspect", "16:9"), fps = Number(opt("--fps", "30"));
const outMp4 = opt("--out", "out/film.mp4"), port = Number(opt("--port", "8765")), host = opt("--host", "127.0.0.1"), linger = Number(opt("--linger", "120"));

const now = () => Date.now();
const state = {
  target, aspect, fps, outMp4, startedAt: now(), phase: "qa", meta: null, frame: 0, totalFrames: 0, t: 0,
  renderStartedAt: null, fpsNow: 0, etaMs: null, stageAt: {}, stageDone: {}, log: [], error: null, sizeBytes: 0, updated: now(),
};
let lastJpeg = null; const win = [];
const log = (m) => { state.log.push({ at: now() - state.startedAt, m }); if (state.log.length > 60) state.log.shift(); };

function onProgress(e) {
  const at = now();
  if (e.stage === "meta") { state.meta = e.meta; state.totalFrames = Math.round(e.meta.duration * fps); log(`Sahne okundu: ${e.meta.title || e.meta.id} · ${e.meta.duration}s · ${aspect}`); }
  else if (e.stage === "render") {
    if (!state.renderStartedAt) { state.renderStartedAt = at; log("Kare render'ı başladı"); }
    state.phase = "render"; state.stageAt.render ??= at;
    state.frame = e.frame; state.totalFrames = e.totalFrames; state.t = e.t;
    win.push([at, e.frame]); while (win.length > 2 && at - win[0][0] > 6000) win.shift();
    if (win.length > 1) { const [t0, f0] = win[0], [t1, f1] = win[win.length - 1]; state.fpsNow = t1 > t0 ? ((f1 - f0) * 1000) / (t1 - t0) : 0; }
    const rate = state.fpsNow || (e.frame / Math.max(1, (at - state.renderStartedAt) / 1000));
    state.etaMs = rate > 0 ? ((e.totalFrames - e.frame) / rate) * 1000 : null;
    if (e.jpeg) lastJpeg = e.jpeg;
  } else if (e.stage === "mux") { state.phase = "mux"; state.stageDone.render = at; state.stageAt.mux = at; state.etaMs = 0; log("Kareler bitti, ses ile birleştiriliyor"); }
  else if (e.state === "start") { state.phase = e.stage; state.stageAt[e.stage] = at; log(`${e.stage.toUpperCase()} başladı`); }
  else if (e.state === "done") { state.stageDone[e.stage] = at; log(`${e.stage.toUpperCase()} tamam`); }
  state.updated = at; broadcast();
}

const clients = new Set();
const snapshot = () => JSON.stringify({ ...state, now: now(), hasPreview: !!lastJpeg });
function broadcast() { const msg = `data: ${snapshot()}\n\n`; for (const c of clients) c.write(msg); }

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`data: ${snapshot()}\n\n`); clients.add(res); req.on("close", () => clients.delete(res)); return;
  }
  if (url === "/state.json") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(snapshot()); }
  if (url === "/preview.jpg") { if (!lastJpeg) { res.writeHead(204); return res.end(); } res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); return res.end(lastJpeg); }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(fs.readFileSync(path.join(here, "render-dashboard.html")));
});
await new Promise((r) => server.listen(port, host, r));
console.log(`Render paneli: http://${host === "0.0.0.0" ? "localhost" : host}:${port}/`);
setInterval(() => { if (state.phase !== "done" && !state.error) { state.updated = now(); broadcast(); } }, 500);

try {
  await buildCompleteFilm({ target, aspect, fps, outMp4, outPoster: opt("--poster"), withVoice: !args.includes("--no-voice"), onProgress });
  state.phase = "done"; state.stageDone.mux = now(); state.etaMs = 0; state.frame = state.totalFrames;
  try { state.sizeBytes = fs.statSync(outMp4).size; } catch {}
  log(`Bitti: ${outMp4}`);
} catch (e) {
  state.error = String(e.message || e).slice(0, 1500); log("HATA: " + state.error.split("\n")[0]);
}
state.updated = now(); broadcast();
console.log(state.error ? "Render hatası: " + state.error : `Bitti: ${outMp4} (${(state.sizeBytes / 1e6).toFixed(1)} MB) · ${((now() - state.startedAt) / 1000).toFixed(0)} sn`);
setTimeout(() => { server.close(); process.exit(state.error ? 1 : 0); }, linger * 1000);
