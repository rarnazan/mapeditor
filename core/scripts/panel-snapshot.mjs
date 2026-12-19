#!/usr/bin/env node
/** Writes a self-contained HTML snapshot of a running render panel: node core/scripts/panel-snapshot.mjs [port] [out.html] */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const port = process.argv[2] || "8765", out = process.argv[3] || "out/render-panel.html";
const state = await (await fetch(`http://127.0.0.1:${port}/state.json`)).json();
let preview = null;
if (state.hasPreview) { const r = await fetch(`http://127.0.0.1:${port}/preview.jpg`); preview = "data:image/jpeg;base64," + Buffer.from(await r.arrayBuffer()).toString("base64"); }
const html = fs.readFileSync(path.join(here, "render-dashboard.html"), "utf8")
  .replace("<script>\nconst STAGES", `<script>window.__SNAPSHOT__ = ${JSON.stringify({ state, preview, taken: Date.now() })};</script>\n<script>\nconst STAGES`);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html); console.log(out, (html.length / 1e3).toFixed(0) + " KB", `${state.frame}/${state.totalFrames}`);
