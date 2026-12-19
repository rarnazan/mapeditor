# HANDOFF — harita filmi stüdyosunun hafızası

Bu dosya, önceki oturumlarda (Claude Code, bulut ortamı) öğrenilen her şeyi taşır. Yeni bir oturumda **önce bunu oku**, sonra `AGENTS.md`, `CLAUDE.md` ve `docs/MAPFX.md`. Kullanıcı Türkçe yazar; cevaplar Türkçe olmalı.

Kod, MIT lisanslı `rarnazan/explainer-video` (upstream: `doorlessai/explainer-video`) motorundan çıkarıldı. Aynı motorda stil şablonları ve MCP sunucusu da var; burada yalnızca harita filmi için gerekenler duruyor.

---

## 1. Hızlı başlangıç

```bash
npm install                                        # three + playwright-core
export CHROME_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome   # ortama göre; Chromium yolu
pip install numpy scipy edge-tts                   # ses karışımı ve Türkçe TTS
node core/tests/mapfx.test.mjs                     # 4 satır "ok" yazmalı
node core/render/readcheck.mjs projects/<proje>/index.html --aspect both   # zorunlu QA
```

**Her videoyu canlı render panelinden render et** (kullanıcı onayladı):
```bash
setsid nohup node core/scripts/render-dashboard.mjs projects/<proje>/index.html --aspect 9:16 \
  --out out/<ad>-9x16.mp4 --port 877x --linger 5 > /tmp/dash.log 2>&1 < /dev/null & disown
# log'da "Bitti: …" yazınca hazır. Anlatımlı filmlerde TTS + ses karışımı otomatik (--no-voice ile kapanır).
```
- Süre: 62 sn'lik anlatımlı film ≈ 6,5 dk, 55 sn'lik anlatımsız demo ≈ 3,5 dk (bulutta 3–6 kare/sn).
- Uzun render'ı mutlaka `setsid nohup … & disown` ile başlat; oturum durursa süreç ölmesin.
- Çıktı kontrolü: `ffprobe` (1080×1920), `ffmpeg -af ebur128` (hedef −14 LUFS; anlatımsız demolar ≈ −17), birkaç kare.
- Tek kare görmek için: `PROJ=<proje> node tools/session/shots.mjs 9:16 <çıktı-klasörü> 3 12 24` (dosyalar `s_<t>.png`, noktalar `_` olur).
- Bulutta TTS için `edge-tts` proxy CA'sını kullanmalı: `PYTHONPATH` içine `tools/session/edge-tts-proxy-sitecustomize.py` dosyasını `sitecustomize.py` adıyla koy. **TLS doğrulamasını asla kapatma.**
- Yeni TTS varsayılan sesi `tr-TR-AhmetNeural` (`core/audio/tts_align.py`).
- **ElevenLabs TTS:** `TTS_ENGINE=elevenlabs` (ya da `ELEVENLABS_API_KEY` tanımlıysa otomatik) ile `tts_align.py` `eleven_multilingual_v2` + `with-timestamps` kullanır; kelime zamanları karakter hizalamasından türetilir. Ses: `--voice`/`ELEVENLABS_VOICE_ID`; varsayılan kullanıcının klon sesi "Ramazan" (`CPS2Dw63aVtqRvprgFMi`; aynı adlı ikinci klon: `3WeaU5BpDomRQyPiSMP1`). Hata olursa edge-tts'e düşer. Bulutta anahtar `api.elevenlabs.io` için ortam ağ sırrı olarak kayıtlı (proxy `xi-api-key` ekler); render komutuna `TTS_ENGINE=elevenlabs ELEVENLABS_API_KEY=proxy-injected` ön ekle. Yerelde gerçek anahtarı ver.

## 2. Kütüphane haritası

| Dosya | İş |
|---|---|
| `core/runtime/stage.js` | `ExplainerStage`: tuval, `drawText` (role/decorative, readcheck için), `drawCaptions`, `safe`, `isPortrait`, `meta` |
| `core/runtime/motion.js` | `clamp, lerp, smoothstep, smootherstep, withAlpha, createRng, noise2D` |
| `core/runtime/mapfx.js` | 21 efekt (aşağıda) + `regionOf, curvePts, boundsOfD, colorFor` |
| `core/runtime/mapcam.js` | `MapCamera`: dive, pullBack, reveal, streetZoom, steps, follow, pan, cuts (zamanın saf fonksiyonu) |
| `core/runtime/mapfx-hooks.js` | 9 açılış hook'u + `pickHook(konu)` + `keywordLine`, `people`, `flame` |
| `core/runtime/mapfx-sfx.js` | efekt/kamera/hook → ses tablosu, `sfxTimeline([{id,t,count,times}])` |
| `projects/osmanli/geo.js` | Natural Earth 1:10m'den pişirilmiş ülkeler (`COARSE`, `FINE`), `UNIT=100, LON0=-14, LAT_TOP=72` |
| `projects/osmanli/tools/bake-geo.mjs` | geo'yu yeniden üretir (`npm i world-atlas topojson-client` gerekir) |
| `core/audio/*.py` | sentezlenen sesler (`synth_audio.py`), TTS hizalama, −14 LUFS karışım |
| `core/scripts/render-dashboard.*` | canlı render paneli (sunucu + HTML), `panel-snapshot.mjs` anlık görüntü |

Projeksiyon: `wx=(lon-LON0)*UNIT`, `wy=(MTOP-merc(lat))*UNIT`, `MTOP=merc(LAT_TOP)`; kamera ölçeği `s` = ekran pikseli / dünya birimi (eski `k = s*UNIT`).

**Ses sentezleyicisi sınırı:** `whoosh, pop, click, keystroke, marker, riser, sub_drop, impact, stomp, chime, radar_ping, paper_flip, data_tick, glitch, shutter` var. Tanımsız ad (ör. `stamp`, `ping`, `sub_hit`) varsayılan "stamp" vuruşuna düşer.

**Demolar:** `projects/mapfx-demo` (22 efekt), `projects/mapcam-demo` (8 kamera hareketi), `projects/mapfx-hooks-demo` (9 hook, konu cümlesi → `pickHook` → hook).

## 3. Kullanıcının kalıcı kuralları ve tercihleri

1. **Sormadan ekle:** Harita filmlerinde konuya uyan efekt, kamera hareketi, ses ve açılış hook'unu sormadan kullan. Konuya uymayanı zorla ekleme.
2. **Canlı render paneli her render'da:** ilerlemeyi "Canlı Render Paneli" artifact'ına yansıt (bkz. §6), söylenmesini bekleme.
3. **Yer etiketleri:** Anlatımda bir yer anılınca adı haritada çıksın. Etikette tür yazısı olmasın ("ŞEHİR", "DEVLET" yok); yalnızca ad. Türler kenar rengi ve işaret şekliyle ayrılır (şehir krem/kırmızı kare, devlet koyu/altın, prenslik mor, ada yeşil/elmas, nehir mavi, bölge turuncu büyük yazı, deniz camgöbeği italik).
4. **Kamera eğme (`tiltPost`) kaldırıldı**, geri ekleme.
5. **Ses:** referanslardaki gibi seyrek ve konuşmanın altında; whoosh nadir.
6. Anlatım dili ve yazılar Türkçe. Tarih/tutarları kaynakla kontrol edilmemiş say; videoda ve teslim mesajında "yayından önce kaynakla doğrula" notu düş.
7. Teslim mesajı: dosya yolu, süre/çözünürlük/LUFS, bakılan kareler, bakılmayan/yapılmayan şeyler açıkça yazılır.
8. Gizlilik: kullanıcının e-postasını ya da kişisel bilgisini dış servislere gönderme. Commit mesajlarına model adı yazma.
9. PR'ı yalnızca istenirse aç.
10. `CLAUDE.md`'deki **Atomik Özgün İçerik Üretim Motoru** transkript verilince sormadan çalışır.

## 4. Üretilen filmler ve durumları

| Proje | Ne | Not |
|---|---|---|
| `projects/haraci-avrupa` | "Osmanlı'ya vergi ödeyen kaç Avrupa devleti vardı?" — 62,4 sn, 9:16, Türkçe anlatım | Son sürüm v5: `pickHook`→`titleCard` açılışı, `mapcam` kamerası, bölge parlama/tarama, `flowRoute` haraç rotaları. Anlatım `narration.txt`'te |
| `projects/osmanli` | Osmanlı tarihi, 58,6 sn, 9:16 | Fetih ve kayıp yılları yaklaşık/şematik; Romanya, Moldova vasal olarak soluk |
| Hürmüz (`styles/geopolitics-chokepoint` upstream demosu) | "21 Miles Wide" 24 sn | Bu depoda yok; upstream'de |

**Doğrulanmamış olgular (haraç filmi):** Bulgar çarı 1371, Bizans imparatoru 1373 haracı; Bosna 25.000 duka/yıl; Dubrovnik 12.500 duka/yıl; Naksos 5.000 duka; Habsburg 30.000 duka (1547'den sonra); "12 devlet" sayısı bir sayım tercihidir. Kaynak kontrolü yapılmadı.

## 5. Referans videolardan çıkarılan bilgi

Kullanıcı 10 referans video verdi (dosyalar bu depoda **yok**): Darién Gap, İspanya'nın garip sınırları, ABD nüfusu (%80 doğuda), Diomede adaları, Hitler/İsviçre, "Boş toprakları silsek", Konstantinopolis, Türkiye–ABD toprak, Tristan da Cunha, "Osmanlı topraklarında bugün kaç ülke". Çıkarılanlar:

- **Efektler (kullanıcının seçtiği 22):** kırmızı X açılış, parlayan bölge, konu dışını karartma, akan rota, ölçü oku, sınır çizgisi/yatık ülke adı/eğri yazı, kalın sınır, taramalı dolgu, bayrak dokulu dolgu, sancak rozeti, karakter rozeti, çizgi anlatıcı, bulutlar, ülke/kıta renkleri, kesme ritmi, arazi gölgesi, yönlendirme oku, not etiketi, gemi rotası, uçuş yayı. (Kamera eğme kaldırıldı.)
- **Kamera (seçilen 8):** dive, follow, pullBack, punchCuts, reveal, straitPan, streetZoom, threeStep. **Seçilmeyen (backlog):** kuşbakışı adaya yaklaşma (`topdown`), çizim harita kayması (`illustpan`), sayaçla bölgeler arası uçuş (`counterfly`), yakın plan detay (`macro`), yavaş sürüklenme (`drift`), bulanıktan netliğe odak (`rackfocus`).
- **Ses analizi:** bulgular `docs/MAPFX.md` "Sound" bölümünde (konuşma baskın, yan kanal 14–32 LU altta, 3–4 sn'de bir vurgu, iki vurgu şekli tok/tik, whoosh nadir, ses görüntüden ≈0,08 sn sonra, gerilimde tekrarlı alçak vuruş). Yöntem: `tools/ref-audio-analysis/` (sahne kesmeleri etrafında bant enerjisi, yan kanal L−R). Betikler yükleme yollarına bağlı, referans dosyaları gerekir. Sonuçlar alt sınırdır (konuşma maskeler), ses türleri bant enerjisinden tahmindir.
- **Hook mekanizmaları** (yapı çıkarıldı, kopyalanmadı): impossible, spotlight, splitStat, closeness, crowd, whatIf, counter, titleCard, zoomNowhere. Tablo `docs/MAPFX.md` "Opening hooks" bölümünde. Yalnızca ilk 5 sn'den 6 kare incelendi; her hook'un kare kare zamanlaması ölçülmedi.

## 6. Canlı render paneli (artifact)

- Artifact: "Canlı Render Paneli", slug `2f60c5fd-4357-408a-acf4-f2546001e1f0`, https://claude.ai/artifact/6rKt49oroa7z2QhebZe7kK (kullanıcıya özel; başka hesapta bulunmayabilir — yoksa `core/scripts/render-dashboard.html` içeriğiyle yeniden oluştur, db yeteneğini `{"db":{}}` olarak bildir).
- Sayfa `render/state` db belgesini dinler; alanlar `/state.json`'dan gelir: `phase, frame, totalFrames, t, fpsNow, etaMs, target, aspect, outMp4, meta(JSON string), log(JSON string), stageAt, stageDone, error, sizeBytes, updated, now`.
- Render süreci artifact'a yazamaz (bulut ağı kısıtlı). Claude, render sırasında `tools/session/render-state-mini.py` çıktısını `db_write merge` ile (her seferinde `ifVersion`) panele yazar: başta, ortada, sonda. Panel gerçek zamanlıdır ama veri Claude'dan gelir; saniye saniye akış için render'ı kendi bilgisayarında `render-dashboard.mjs` ile çalıştır ve `http://127.0.0.1:8765/` aç.
- Betikler port ve yolu içinde sabit tutar (`render-state-to-doc.py`); kullanırken portu güncelle.

## 7. Bilinen sınırlar ve tuzaklar

- **Coğrafya kapsamı:** `geo.js` Avrupa, Orta Doğu, Kuzey Afrika, Rusya/Orta Asya'nın bir kısmını içerir (116 ülke, boylam ≈ −14…64, enlem ≤ 72). Kırgızistan, Tacikistan, Moğolistan, Çin, Amerikalar yok. Başka bölge için `bake-geo.mjs` ile yeniden pişir. Doğruluk 1:10m sadeleştirilmiş; İstanbul için ayrı ince yol var, adalar ve küçük ülkeler kaba.
- `hatchFill` bir ilerleme (`p`) parametresi almaz; solmayı `ctx.globalAlpha` ile yap. `flagFill`'de büyük bir bölgeye `emblem: "crescent"` koyma (hilal bölge ortasında dev görünür).
- `pickHook` kesme işaretinden sonraki ekleri atar ("Osmanlı'ya" → "osmanlı"); ≤3 harflik etiketler tam kelime ister.
- `mapfx-sfx.js` `sfxTimeline`, aynı efektin vuruşlarını birbirinden seyreltmez, farklı efektlerin yakın vuruşlarını `minGap` ile seyreltir.
- ffmpeg `fps=` filtresi kareleri aralığın ortasına koyar; GIF/kare zamanlarında yarım adım kaydır.
- Readcheck, yazı kutularının kenara taşmasını ve üst üste binmesini yakalar; okunması gereken tüm yazıları `st.drawText` ile çiz.
- Üst motorun `npm test` zinciri bulutta 6. adımda (132 stil, WebGL) zaman aşımına uğruyordu; bu depoda o zincir yok, `npm test` yalnız saf fonksiyon testlerini çalıştırır.
- `tools/session/*` oturum yardımcılarıdır; yolları oturuma göre düzenle.

## 8. Yapılacaklar / fikirler

- `haraci-avrupa` için 16:9 sürümü render edilmedi.
- Haraç filmine ikinci hook (`counter` ile "12") eklenebilir.
- Seçilmeyen 6 kamera hareketi yazılmadı.
- Dünya haritası (Amerikalar, Asya) geo'su; Darién/ABD gibi konular için gerekli.
- `mapfx-hooks`: yalnızca demo konularında denendi; yeni konularda `pickHook` etiketleri genişletilmeli.
- Referans ses/hook analizini kare ve kelime düzeyinde (transkriptli) derinleştirmek istenirse `CLAUDE.md` motoru kullanılabilir.
