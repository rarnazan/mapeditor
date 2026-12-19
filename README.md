# mapeditor

Saf kodla harita filmi stüdyosu: harita efektleri (`mapfx`), kamera hareketleri (`mapcam`), açılış hook'ları (`mapfx-hooks`), eşleşen sesler (`mapfx-sfx`), 9:16 ve 16:9 render, canlı render paneli.

- **Hafıza / devir teslim:** [`HANDOFF.md`](HANDOFF.md)
- **Kütüphane dokümanı:** [`docs/MAPFX.md`](docs/MAPFX.md)
- **Ajan kuralları:** [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md)

```bash
npm install && node core/tests/mapfx.test.mjs
node core/render/readcheck.mjs projects/mapfx-hooks-demo/index.html --aspect both
node core/scripts/render-dashboard.mjs projects/mapfx-hooks-demo/index.html --aspect 9:16 --out out/demo.mp4
```

MIT lisanslı `explainer-video` motorundan türetilmiştir (bkz. `LICENSE`).
