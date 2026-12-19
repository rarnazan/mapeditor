#!/usr/bin/env python3
"""
explainer-video · core/audio/tts_align.py
Free Neural TTS & Word/Sentence Timestamp Alignment:
1. Primary: edge-tts (default) or ElevenLabs (--engine elevenlabs / TTS_ENGINE=elevenlabs)
   edge-tts (zero API key, neural English & Chinese voices + exact boundary cues -> captions.json + .srt).
2. Offline Fallback: macOS `say` + FFmpeg (guarantees local offline tests & previews always succeed).
"""

import argparse
import asyncio
import base64
import json
import os
import urllib.error
import urllib.request
import platform
import shutil
import subprocess
import tempfile


DEFAULT_VOICES = {
    "en": "en-US-ChristopherNeural",
    "en-female": "en-US-AriaNeural",
    "zh": "zh-CN-YunxiNeural",
    "zh-female": "zh-CN-XiaoxiaoNeural",
    "tr": "tr-TR-AhmetNeural",
    "tr-female": "tr-TR-EmelNeural",
}


# ElevenLabs: multilingual model (Turkish included). Voice id can be overridden with
# --voice or ELEVENLABS_VOICE_ID. The key is read from ELEVENLABS_API_KEY; in sandboxes
# where the network proxy injects the real key into the `xi-api-key` header, any dummy
# value works (the proxy replaces it).
ELEVENLABS_DEFAULT_VOICE = "CPS2Dw63aVtqRvprgFMi"  # "Ramazan" (cloned, tr); alternatif klon: 3WeaU5BpDomRQyPiSMP1
ELEVENLABS_MODEL = "eleven_multilingual_v2"


def chars_to_words(chars: list, starts: list, ends: list) -> list:
    words, buf, ws, we = [], "", None, None
    for ch, a, b in zip(chars, starts, ends):
        if ch.isspace():
            if buf:
                words.append({"text": buf, "start": round(ws, 3), "end": round(we, 3)})
                buf, ws, we = "", None, None
            continue
        if ws is None:
            ws = a
        buf += ch
        we = b
    if buf:
        words.append({"text": buf, "start": round(ws, 3), "end": round(we, 3)})
    return words


def synthesize_elevenlabs(text: str, voice_id: str, out_mp3: str, model: str = None):
    key = os.environ.get("ELEVENLABS_API_KEY") or "proxy-managed"
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps?output_format=mp3_44100_128"
    body = json.dumps({
        "text": text,
        "model_id": model or os.environ.get("ELEVENLABS_MODEL", ELEVENLABS_MODEL),
    }).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "xi-api-key": key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            data = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"ElevenLabs HTTP {e.code}: {e.read()[:300]!r}")
    with open(out_mp3, "wb") as f:
        f.write(base64.b64decode(data["audio_base64"]))
    al = data.get("alignment") or data.get("normalized_alignment") or {}
    words = chars_to_words(al.get("characters", []), al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", []))
    return words, []


def _cache_paths(text: str, voice_id: str, model: str):
    import hashlib
    root = os.environ.get("TTS_CACHE_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".tts-cache")
    key = hashlib.sha1(f"elevenlabs|{voice_id}|{model}|{text}".encode("utf-8")).hexdigest()[:20]
    return os.path.abspath(root), key


def format_srt_time(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    hrs = ms_total // 3600000
    rem = ms_total % 3600000
    mins = rem // 60000
    rem %= 60000
    secs = rem // 1000
    ms = rem % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def write_srt(cues: list, srt_path: str):
    lines = []
    for idx, c in enumerate(cues, 1):
        lines.append(str(idx))
        lines.append(f"{format_srt_time(c['start'])} --> {format_srt_time(c['end'])}")
        lines.append(c["text"])
        lines.append("")
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


async def synthesize_edge_tts(text: str, voice: str, rate: str, out_mp3: str):
    import edge_tts

    communicate = edge_tts.Communicate(text, voice=voice, rate=rate, boundary="WordBoundary")
    words = []
    sentences = []
    with open(out_mp3, "wb") as audio_f:
        async for chunk in communicate.stream():
            ctype = chunk.get("type")
            if ctype == "audio":
                audio_f.write(chunk["data"])
            elif ctype == "WordBoundary":
                offset_s = chunk["offset"] / 10_000_000.0
                dur_s = chunk["duration"] / 10_000_000.0
                words.append({"text": chunk["text"], "start": round(offset_s, 3), "end": round(offset_s + dur_s, 3)})
            elif ctype == "SentenceBoundary":
                offset_s = chunk["offset"] / 10_000_000.0
                dur_s = chunk["duration"] / 10_000_000.0
                sentences.append({"text": chunk["text"], "start": round(offset_s, 3), "end": round(offset_s + dur_s, 3)})
    return words, sentences


def group_words_to_cues(words: list, max_words: int = 7) -> list:
    if not words:
        return []
    cues = []
    buf = []
    for w in words:
        buf.append(w)
        punct = w["text"].endswith((".", "!", "?", ",", ";", ":", "。", "！", "？"))
        if len(buf) >= max_words or (punct and len(buf) >= 3):
            cues.append({
                "start": buf[0]["start"],
                "end": max(buf[-1]["end"], round(buf[0]["start"] + 0.45, 3)),
                "text": " ".join(x["text"] for x in buf),
                "words": buf[:],
            })
            buf.clear()
    if buf:
        cues.append({
            "start": buf[0]["start"],
            "end": max(buf[-1]["end"], round(buf[0]["start"] + 0.45, 3)),
            "text": " ".join(x["text"] for x in buf),
            "words": buf[:],
        })
    return cues


def probe_duration(media_path: str) -> float:
    out = subprocess.check_output([
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        media_path,
    ], text=True).strip()
    return float(out)


def fallback_offline_tts(text: str, out_wav: str, lang: str) -> tuple:
    """Offline fallback using macOS `say` if available, else clean silence paced at natural WPM."""
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)
    clauses = [s.strip() for s in text.replace("。", ".").replace("！", "!").split(".") if s.strip()]
    if not clauses:
        clauses = [text.strip() or "Explainer video"]

    if platform.system() == "darwin" and shutil.which("say"):
        with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as tf:
            tmp_aiff = tf.name
        try:
            voice_arg = ["-v", "Tingting"] if lang.startswith("zh") else ["-v", "Samantha"]
            subprocess.run(["say", *voice_arg, "-o", tmp_aiff, text], check=True)
            subprocess.run([
                "ffmpeg", "-y", "-i", tmp_aiff, "-ar", "48000", "-ac", "2", out_wav
            ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            dur = probe_duration(out_wav)
        finally:
            if os.path.exists(tmp_aiff):
                os.unlink(tmp_aiff)
    else:
        # Pure deterministic silent timing track (155 WPM)
        word_count = max(4, len(text.split()))
        dur = max(2.5, word_count / 2.6)
        subprocess.run([
            "ffmpeg", "-y", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo:d={dur:.2f}", out_wav
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    total_chars = sum(len(c) for c in clauses) or 1
    cursor = 0.08
    cues = []
    usable = max(1.0, dur - 0.2)
    for cl in clauses:
        seg_d = usable * (len(cl) / total_chars)
        cues.append({
            "start": round(cursor, 3),
            "end": round(cursor + seg_d - 0.04, 3),
            "text": cl,
        })
        cursor += seg_d
    return dur, cues


def generate_voiceover(text: str, out_wav: str, out_json: str = None, out_srt: str = None, lang: str = "en", voice: str = None, rate: str = "+0%", force_offline: bool = False, engine: str = None) -> dict:
    engine = (engine or os.environ.get("TTS_ENGINE") or ("elevenlabs" if os.environ.get("ELEVENLABS_API_KEY") else "edge")).lower()
    if engine == "elevenlabs":
        chosen_voice = voice or os.environ.get("ELEVENLABS_VOICE_ID") or ELEVENLABS_DEFAULT_VOICE
    else:
        chosen_voice = voice or DEFAULT_VOICES.get(lang, DEFAULT_VOICES["en"])
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)

    engine_used = "elevenlabs" if engine == "elevenlabs" else "edge-tts"
    cues = []
    words = []

    if not force_offline:
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
            tmp_mp3 = tf.name
        try:
            if engine == "elevenlabs":
                try:
                    model = os.environ.get("ELEVENLABS_MODEL", ELEVENLABS_MODEL)
                    root, key = _cache_paths(text, chosen_voice, model)
                    c_wav, c_json = os.path.join(root, key + ".wav"), os.path.join(root, key + ".words.json")
                    if os.path.exists(c_wav) and os.path.exists(c_json):      # identical text+voice -> identical audio and timings
                        shutil.copyfile(c_wav, out_wav)
                        with open(c_json, encoding="utf-8") as f:
                            words = json.load(f)
                        dur = probe_duration(out_wav)
                        cues = group_words_to_cues(words)
                        return _finish(out_wav, out_json, out_srt, "elevenlabs", chosen_voice, dur, cues, words)
                    words, sentences = synthesize_elevenlabs(text, chosen_voice, tmp_mp3, model)
                    os.makedirs(root, exist_ok=True)
                    subprocess.run(["ffmpeg", "-y", "-i", tmp_mp3, "-ar", "48000", "-ac", "2", c_wav], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    with open(c_json, "w", encoding="utf-8") as f:
                        json.dump(words, f, ensure_ascii=False)
                except Exception as e:
                    print(f"[tts] ElevenLabs failed ({e}); falling back to edge-tts", file=__import__("sys").stderr)
                    engine_used = "edge-tts"
                    chosen_voice = DEFAULT_VOICES.get(lang, DEFAULT_VOICES["en"])
                    words, sentences = asyncio.run(synthesize_edge_tts(text, chosen_voice, rate, tmp_mp3))
            else:
                words, sentences = asyncio.run(synthesize_edge_tts(text, chosen_voice, rate, tmp_mp3))
            if os.path.getsize(tmp_mp3) > 512:
                subprocess.run([
                    "ffmpeg", "-y", "-i", tmp_mp3, "-ar", "48000", "-ac", "2", out_wav
                ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                dur = probe_duration(out_wav)
                cues = group_words_to_cues(words) if words else sentences
            else:
                raise RuntimeError("Empty edge-tts stream")
        except Exception:
            engine_used = "offline-fallback"
            dur, cues = fallback_offline_tts(text, out_wav, lang)
        finally:
            if os.path.exists(tmp_mp3):
                os.unlink(tmp_mp3)
    else:
        engine_used = "offline-fallback"
        dur, cues = fallback_offline_tts(text, out_wav, lang)

    return _finish(out_wav, out_json, out_srt, engine_used, chosen_voice, dur, cues, words)


def _finish(out_wav, out_json, out_srt, engine_used, chosen_voice, dur, cues, words) -> dict:
    payload = {
        "engine": engine_used,
        "voice": chosen_voice,
        "duration": round(dur, 3),
        "cues": cues,
        "words": words,
    }
    if out_json:
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(payload, f, indent=2, ensure_ascii=False)
    if out_srt and cues:
        write_srt(cues, out_srt)
    return payload


def main():
    p = argparse.ArgumentParser(description="Generate neural TTS voiceover + word-aligned captions")
    p.add_argument("--text", help="Narration script text")
    p.add_argument("--script-file", help="Path to text file containing narration")
    p.add_argument("--lang", default="en", help="Language preset: en, en-female, zh, zh-female")
    p.add_argument("--engine", default=None, choices=["edge", "elevenlabs"], help="TTS engine (default: $TTS_ENGINE, else elevenlabs if ELEVENLABS_API_KEY is set, else edge)")
    p.add_argument("--voice", default=None, help="Explicit voice: edge-tts name, or ElevenLabs voice id")
    p.add_argument("--rate", default="+0%", help="Speech rate adjustment, e.g. +5%%")
    p.add_argument("--offline", action="store_true", help="Force local offline TTS fallback")
    p.add_argument("--out-wav", required=True, help="Output 48kHz stereo WAV path")
    p.add_argument("--out-json", default=None, help="Output aligned captions JSON path")
    p.add_argument("--out-srt", default=None, help="Output SRT subtitle path")
    args = p.parse_args()

    text = args.text
    if args.script_file:
        with open(args.script_file, "r", encoding="utf-8") as f:
            text = f.read().strip()
    if not text:
        raise SystemExit("Provide --text or --script-file")

    res = generate_voiceover(
        text=text,
        out_wav=args.out_wav,
        out_json=args.out_json,
        out_srt=args.out_srt,
        lang=args.lang,
        voice=args.voice,
        rate=args.rate,
        force_offline=args.offline,
        engine=args.engine,
    )
    print(json.dumps({"ok": True, "engine": res["engine"], "duration": res["duration"], "cues": len(res["cues"])}))


if __name__ == "__main__":
    main()
