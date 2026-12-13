"""Pre-generate speech files with Google Cloud Text-to-Speech (Chirp 3 HD voices).

Usage: GOOGLE_TTS_API_KEY=... python scripts/gen_audio_google.py audio-texts.json public/audio
       GOOGLE_TTS_API_KEY=... python scripts/gen_audio_google.py --samples public/audio/samples

Same output layout as gen_audio.py (Piper), so the app doesn't care which engine made
the files: public/audio/<lang>/<key>.<voice index>.mp3 plus public/audio/manifest.json.
Already generated files are kept (the deploy caches them), so only new lines cost money.
At this app's size a full run is well under 100k characters: inside Google's monthly free tier
(1M characters for Chirp 3 HD).

Which voices: scripts/tts-voices.json ({"sv": [voice names], "pa": [...]}). An empty list means
auto-pick (2 female + 2 male Chirp 3 HD voices). --samples makes one short clip per available voice,
so the voices can be auditioned in the app (Settings → Voices).
"""

import base64
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = os.environ.get("TTS_API_BASE", "https://texttospeech.googleapis.com/v1")  # override only for tests
LANG_CODES = {"sv": "sv-SE", "pa": "pa-IN"}
VOICES_PER_LANG = int(os.environ.get("TTS_VOICES", "8"))  # half women, half men: different speakers train the ear
# new lines get only the first N speakers (tts-voices.json lists a woman and a man first); clips of the
# other speakers are kept where they already exist, but never paid for again
REQUIRED_VOICES = int(os.environ.get("TTS_REQUIRED_VOICES", "2"))
# silence added before (and after) every clip: phones often swallow the first few hundred ms of a sound,
# which made short words like "Ja" or "ji" come out as a click
PAD_BEFORE_MS, PAD_AFTER_S = 350, 0.15
PAD_LOG = "padded.txt"


def pad_clip(f: Path) -> bool:
    tmp = f.with_name(f.name + ".pad.mp3")
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(f), "-af", f"adelay={PAD_BEFORE_MS}:all=1,apad=pad_dur={PAD_AFTER_S}",
         "-ac", "1", "-b:a", "40k", str(tmp)],
        capture_output=True,
    )
    if r.returncode or not tmp.exists() or tmp.stat().st_size < 200:
        tmp.unlink(missing_ok=True)
        return False
    tmp.replace(f)
    return True


def pad_all(lang_dir: Path) -> None:
    """Pad every clip not padded yet (a list of done files is kept, so it runs once per clip; no API cost)."""
    if not shutil.which("ffmpeg"):
        print(f"{lang_dir.name}: ffmpeg not found; clips not padded")
        return
    log = lang_dir / PAD_LOG
    done = set(log.read_text().split()) if log.exists() else set()
    todo = [f for f in lang_dir.glob("*.mp3") if f.name not in done]
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as pool:
        ok = [f.name for f, good in zip(todo, pool.map(pad_clip, todo)) if good]
    current = {f.name for f in lang_dir.glob("*.mp3")}
    log.write_text("\n".join(sorted((done | set(ok)) & current)))
    print(f"{lang_dir.name}: padded {len(ok)} clips with {PAD_BEFORE_MS} ms of silence ({len(todo) - len(ok)} failed)", flush=True)
# Preferred Chirp 3 HD voices if available (clear, natural); otherwise picked automatically.
PREFERRED = ["Aoede", "Kore", "Charon", "Puck", "Leda", "Fenrir", "Zephyr", "Orus"]
CONFIG = Path(__file__).with_name("tts-voices.json")
KINDS = ("Chirp3-HD",)  # only the natural Chirp 3 HD voices (no Standard / WaveNet)
# one short line per language for auditioning voices: everyday speech + a hard sound combination
SAMPLE_TEXT = {
    "sv": "Hej! Vill du ha en kopp kaffe? Sju sjösjuka sjömän sköljde skjortorna.",
    "pa": "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ? ਮੈਨੂੰ ਚਾਹ ਪਸੰਦ ਹੈ।",
}


def chosen(lang: str) -> list[str]:
    try:
        cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    return [v for v in cfg.get(lang, []) if isinstance(v, str) and v]


def full(lang_code: str, name: str) -> str:
    """'Charon' → 'sv-SE-Chirp3-HD-Charon' (tts-voices.json may use short names)."""
    return name if "-" in name else f"{lang_code}-Chirp3-HD-{name}"


def kind_of(name: str) -> str:
    return next((k for k in KINDS if f"-{k}-" in name), "Other")


def list_voices(lang_code: str) -> list[dict]:
    voices = call(f"{API}/voices?languageCode={lang_code}").get("voices", [])
    return [v for v in voices if lang_code in v.get("languageCodes", []) and kind_of(v["name"]) in KINDS]


# Chirp 3 HD allows about 100-200 requests per minute per project: stay under it, and stop after a
# time budget. Whatever is made is cached, so the next deploy continues where this one stopped.
RPM = float(os.environ.get("TTS_RPM", "90"))
DEADLINE = time.time() + 60 * float(os.environ.get("TTS_MAX_MINUTES", "25"))
_lock = threading.Lock()
_next = [0.0]


# Monthly character cap: Chirp 3 HD is free up to 1M characters a month. Stop before that; the
# count lives in usage.json next to the clips (kept by the deploy cache) and resets each month.
MONTH_CAP = int(os.environ.get("TTS_MONTH_CAP", "900000"))
_usage_lock = threading.Lock()
_usage = {"month": time.strftime("%Y-%m", time.gmtime()), "chars": 0, "path": None}


def load_usage(out_dir: Path) -> None:
    path = out_dir / "usage.json"
    _usage["path"] = path
    data = json.loads(path.read_text()) if path.exists() else {}
    # characters used this month before usage.json existed, e.g. TTS_USED_BEFORE="2026-12:323000"
    seed = dict(x.split(":") for x in os.environ.get("TTS_USED_BEFORE", "").split(",") if ":" in x)
    _usage["chars"] = int(data.get(_usage["month"], seed.get(_usage["month"], 0)))
    print(f"TTS usage {_usage['month']}: {_usage['chars']} of {MONTH_CAP} characters so far", flush=True)


def reserve(n: int) -> bool:
    """Book n characters against this month's cap; False = over the cap, skip this clip."""
    with _usage_lock:
        if _usage["chars"] + n > MONTH_CAP:
            return False
        _usage["chars"] += n
        return True


def save_usage() -> None:
    path = _usage["path"]
    if not path:
        return
    data = json.loads(path.read_text()) if path.exists() else {}
    data[_usage["month"]] = _usage["chars"]
    path.write_text(json.dumps(data, indent=1))


def throttle() -> None:
    with _lock:
        now = time.time()
        wait = max(0.0, _next[0] - now)
        _next[0] = max(now, _next[0]) + 60.0 / RPM
    if wait:
        time.sleep(wait)


def out_of_time() -> bool:
    return time.time() > min(DEADLINE, LANG_DEADLINE[0])


LANG_DEADLINE = [float("inf")]  # each language gets its share of the time, so none waits for the other


def call(url: str, body: dict | None = None) -> dict:
    key = os.environ["GOOGLE_TTS_API_KEY"]
    sep = "&" if "?" in url else "?"
    req = urllib.request.Request(
        f"{url}{sep}key={key}",
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json"},
    )
    for attempt in range(8):
        throttle()
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503) and attempt < 7:
                if e.code == 429:  # over the per-minute quota: let the minute pass
                    with _lock:
                        _next[0] = max(_next[0], time.time() + 20 + 10 * attempt)
                else:
                    time.sleep(2**attempt)
                continue
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < 7:
                time.sleep(2**attempt)
                continue
            raise RuntimeError(f"Google TTS network error: {e}") from None
            # never print the URL: it contains the key
            raise RuntimeError(f"Google TTS HTTP {e.code}: {e.read()[:300]!r}") from None
    raise RuntimeError("unreachable")


def pick_voices(lang_code: str, wanted: list[str] | None = None) -> list[str]:
    voices = list_voices(lang_code)
    if wanted:
        names = {v["name"] for v in voices}
        ok = [w for w in wanted if w in names]
        for w in wanted:
            if w not in names:
                print(f"{lang_code}: voice {w} not available; ignored")
        if ok:
            print(f"{lang_code}: chosen voices {ok}")
            return ok
    for kind in KINDS:
        tier = [v for v in voices if f"-{kind}-" in v["name"]]
        if not tier:
            continue
        tier.sort(key=lambda v: (PREFERRED.index(v["name"].split("-")[-1]) if v["name"].split("-")[-1] in PREFERRED else 99, v["name"]))
        female = [v["name"] for v in tier if v.get("ssmlGender") == "FEMALE"]
        male = [v["name"] for v in tier if v.get("ssmlGender") == "MALE"]
        chosen: list[str] = []
        while len(chosen) < VOICES_PER_LANG and (female or male):
            if female:
                chosen.append(female.pop(0))
            if male and len(chosen) < VOICES_PER_LANG:
                chosen.append(male.pop(0))
        print(f"{lang_code}: {kind} voices {chosen}")
        return chosen
    return []


def synth(lang_code: str, voice: str, text: str, out: Path) -> int:
    res = call(
        f"{API}/text:synthesize",
        {"input": {"text": text}, "voice": {"languageCode": lang_code, "name": voice}, "audioConfig": {"audioEncoding": "MP3"}},
    )
    out.write_bytes(base64.b64decode(res["audioContent"]))
    return len(text)


def samples(out_dir: Path) -> None:
    """One clip per available voice, plus samples.json for Settings → Voices."""
    out_dir.mkdir(parents=True, exist_ok=True)
    index: dict[str, list[dict]] = {}
    chars = 0
    for lang, code in LANG_CODES.items():
        try:
            voices = list_voices(code)
        except RuntimeError as e:
            print(f"{lang}: could not list voices ({e}); no samples")
            continue
        in_use = set(pick_voices(code, [full(code, w) for w in chosen(lang)])) if voices else set()
        (out_dir / lang).mkdir(exist_ok=True)
        rows = []
        jobs = []
        for v in sorted(voices, key=lambda v: (KINDS.index(kind_of(v["name"])) if kind_of(v["name"]) in KINDS else 99, v["name"])):
            f = out_dir / lang / f"{v['name']}.mp3"
            rows.append({"name": v["name"], "kind": kind_of(v["name"]), "gender": v.get("ssmlGender", ""), "file": f"{lang}/{f.name}", "inUse": v["name"] in in_use})
            if not f.exists():
                jobs.append((v["name"], f))
        def one(job):
            if out_of_time():
                return 0
            try:
                return synth(code, job[0], SAMPLE_TEXT[lang], job[1])
            except RuntimeError as e:  # a voice that can't speak this text: leave it out
                print(f"{lang}: {job[0]} failed ({e})")
                return 0
        with ThreadPoolExecutor(max_workers=4) as pool:
            chars += sum(pool.map(one, jobs))
        index[lang] = [r for r in rows if (out_dir / r["file"]).exists()]
        print(f"{lang}: {len(index[lang])} voice samples ({len(jobs)} new)")
    (out_dir / "samples.json").write_text(json.dumps({"text": SAMPLE_TEXT, "voices": index}, ensure_ascii=False), encoding="utf-8")
    print(f"samples: {chars} characters billed")


def main() -> None:
    if sys.argv[1] == "--samples":
        samples(Path(sys.argv[2]))
        return
    texts = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    load_usage(out_dir)
    manifest_path = out_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}

    by_lang: dict[str, list[dict]] = {}
    for t in texts:
        by_lang.setdefault(t["lang"], []).append(t)

    langs = [l for l in by_lang if l in LANG_CODES]
    for n_lang, (lang, items) in enumerate((l, by_lang[l]) for l in langs):
        # this language's share of the time left (an unused share passes on to the next one)
        LANG_DEADLINE[0] = time.time() + max(0.0, DEADLINE - time.time()) / (len(langs) - n_lang)
        code = LANG_CODES.get(lang)
        if not code:
            continue
        try:
            voices = pick_voices(code, [full(code, w) for w in chosen(lang)])
        except RuntimeError as e:
            print(f"{lang}: could not list voices ({e}); skipped")
            continue
        if not voices:
            print(f"{lang}: no Google voice; skipped")
            continue
        lang_dir = out_dir / lang
        lang_dir.mkdir(exist_ok=True)
        # different voices than last time (e.g. switching from Piper)? start this language afresh
        marker = lang_dir / "voices.json"
        before = json.loads(marker.read_text()) if marker.exists() else []
        # file names are by voice index: when the voice list changes, keep the clips of voices that stay
        # (moved to their new index) and drop the others
        if before != voices:
            moves = {i: voices.index(v) for i, v in enumerate(before) if v in voices}
            tmp = []
            for f in list(lang_dir.glob("*.mp3")):
                key, idx = f.name.split(".")[:2]
                if int(idx) in moves:
                    t = f.with_name(f"{key}.{moves[int(idx)]}.mp3.tmp")
                    f.rename(t)
                    tmp.append(t)
                else:
                    f.unlink()
            for t in tmp:
                t.rename(t.with_name(t.name[: -len(".tmp")]))
            (lang_dir / PAD_LOG).unlink(missing_ok=True)  # file names moved: check the padding afresh
            print(f"{lang}: voices changed, kept {len(moves)} of {len(before)} speakers' clips")
        marker.write_text(json.dumps(voices))

        # text by text (all voices of one line before the next), so a stopped run leaves whole lines ready
        # (first every line with 4 speakers, then the extra speakers: no line waits for voice 8)
        jobs = [(i, v, t) for t in items for i, v in enumerate(voices[:REQUIRED_VOICES]) if not (lang_dir / f"{t['key']}.{i}.mp3").exists()]
        jobs.sort(key=lambda j: 0 if j[0] < 4 else 1)
        errors = []
        capped = [0]

        def one(job) -> int:
            i, v, t = job
            if out_of_time():
                return 0
            if not reserve(len(t["text"])):
                capped[0] += 1
                return 0
            try:
                return synth(code, v, t["text"], lang_dir / f"{t['key']}.{i}.mp3")
            except RuntimeError as e:
                errors.append(str(e))
                return 0

        with ThreadPoolExecutor(max_workers=4) as pool:
            chars = sum(pool.map(one, jobs))
        if errors:
            print(f"{lang}: {len(errors)} requests failed, e.g. {errors[0][:200]}")
        if out_of_time():
            print(f"{lang}: time budget used up; the next deploy continues from here")
        if capped[0]:
            print(f"{lang}: monthly cap of {MONTH_CAP} characters reached; {capped[0]} clips wait for next month (the app uses the Google voice meanwhile)")
        save_usage()
        pad_all(lang_dir)
        # a line is playable as soon as voice 0 exists; "partial" says how many voices a line has so far
        # a line is playable once any voice has it; "partial" lists which voices a line has so far
        have = {}
        for t in items:
            idx = [i for i in range(len(voices)) if (lang_dir / f"{t['key']}.{i}.mp3").exists()]
            if idx:
                have[t["key"]] = idx
        keys = sorted(have)
        manifest[lang] = {"voices": voices, "keys": keys, "partial": {k: v for k, v in have.items() if len(v) < len(voices)}}
        # drop clips of lines that are no longer in the course (keeps the deploy small)
        current = {t["key"] for t in items}
        stale = [f for f in lang_dir.glob("*.mp3") if f.name.split(".")[0] not in current]
        for f in stale:
            f.unlink()
        # the shortest clips, to spot a line the voice could hardly say (e.g. a lone letter)
        text_of = {t["key"]: t["text"] for t in items}
        sizes = sorted((f.stat().st_size, f.name) for f in lang_dir.glob("*.mp3"))
        print(f"{lang}: {len(stale)} old clips removed; shortest: " + ", ".join(f"{text_of[name.split('.')[0]]} ({n} B)" for n, name in sizes[:6]))
        print(f"{lang}: {chars} characters billed, {len(keys) - len(manifest[lang]['partial'])} of {len(items)} texts ready with all {len(voices)} voices, {sum(1 for v in have.values() if len(v) >= min(REQUIRED_VOICES, len(voices)))} with the required {REQUIRED_VOICES} ({len(keys)} playable)", flush=True)

    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")


if __name__ == "__main__":
    main()
