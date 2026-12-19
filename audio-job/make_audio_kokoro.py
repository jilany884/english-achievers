# English Achievers – IELTS Listening audio maker (Kokoro, free, runs on this computer)
# Reads our listening test .txt files (PART headings, "--- Speakers", "--- Script ---"
# with "Name: text" lines and [pause] marks) and makes one MP3 per part plus one
# MP3 for the whole test, with British voices. No account, no key, no internet
# after the first setup.
#
#   python make_audio_kokoro.py listening-test-A.txt           make the audio
#   python make_audio_kokoro.py listening-test-A.txt --check   only show the plan
#   python make_audio_kokoro.py --sample                       one sample per voice
#   python make_audio_kokoro.py --setup                        first download + test
#
# voices.txt (optional): Announcer=bm_george   (one per line, name before ":" in the script)
# Kokoro voices (British): bm_george bm_fable bm_lewis bm_daniel | bf_emma bf_isabella bf_alice bf_lily
# Kokoro licence: Apache 2.0 (free to use in a paid app).
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SR = 24000
MALE = ["bm_fable", "bm_lewis", "bm_daniel", "bm_george"]
FEMALE = ["bf_emma", "bf_isabella", "bf_alice", "bf_lily"]
ANNOUNCER = "bm_george"
SPEED = 0.95          # a little slower than normal speech, like the IELTS recordings
GAP = 0.45            # seconds between two speakers

args = sys.argv[1:]
CHECK = "--check" in args
inputs = [a for a in args if not a.startswith("--")]


def settings():
    out = {}
    p = HERE / "voices.txt"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^\s*([^#=][^=]*?)\s*=\s*(.+?)\s*$", line)
            if m:
                out[m.group(1)] = m.group(2)
    return out


# ---------------- reading the test file (same rules as make-audio.mjs)
def parse(text):
    lines = text.splitlines()
    parts, cur, mode = [], None, ""
    for i, l in enumerate(lines):
        head = re.match(r"^\s*PART\s+(\d)\s*$", l, re.I)
        if head and re.match(r"^#{5,}", lines[i - 1] if i else ""):
            cur = {"n": int(head.group(1)), "speakers": [], "lines": []}
            parts.append(cur)
            mode = ""
            continue
        if not cur:
            continue
        if re.match(r"^--- Speakers", l, re.I):
            mode = "speakers"; continue
        if re.match(r"^--- Script ---", l, re.I):
            mode = "script"; continue
        if re.match(r"^>{3,}|^#{5,}|^--- ", l):
            mode = ""; continue
        if mode == "speakers" and re.match(r"^\s*-\s+", l):
            body = re.sub(r"^\s*-\s+", "", l)
            label = re.split(r"\s+[–-]\s+|\s*\(", body)[0].strip()
            cur["speakers"].append({"label": label, "desc": body.lower()})
        if mode == "script":
            m = re.match(r"^([A-Z][A-Za-z .']{0,40}):\s+(.+)$", l)
            if m:
                cur["lines"].append({"who": m.group(1).strip(), "text": m.group(2).strip()})
            elif l.strip() and cur["lines"]:
                cur["lines"][-1]["text"] += " " + l.strip()
    return parts


def choose_voices(part, over, shift=0):
    # shift changes the voices from test to test (0 = the old fixed choice)
    used = {over.get("Announcer", ANNOUNCER)}
    k0 = part["n"] - 1 + shift
    rot = lambda lst: lst[k0 % len(lst):] + lst[:k0 % len(lst)]
    def pick(lst):
        for v in rot(lst):
            if v not in used:
                return v
        return lst[0]
    vmap = {}
    for s in part["speakers"]:
        if s["label"] in over:
            vmap[s["label"]] = over[s["label"]]; continue
        if re.match(r"^announcer$", s["label"], re.I):
            vmap[s["label"]] = over.get("Announcer", ANNOUNCER); continue
        female = bool(re.search(r"\bfemale\b", s["desc"])) and "male or female" not in s["desc"]
        v = pick(FEMALE if female else MALE)
        used.add(v)
        vmap[s["label"]] = v
    for l in part["lines"]:
        if l["who"] not in vmap:
            female = bool(re.match(r"^(woman|girl|mrs|ms|miss)\b", l["who"], re.I))
            v = over.get(l["who"]) or pick(FEMALE if female else MALE)
            used.add(v)
            vmap[l["who"]] = v
    return vmap


def pause_seconds(token, before):
    n = re.search(r"(\d+)\s*sec", token, re.I)
    if n:
        return int(n.group(1))
    b = before.lower()
    if "one minute" in b:
        return 60
    if re.search(r"check your answers|half a minute", b):
        return 30
    if re.search(r"look at questions|time to look", b):
        return 30
    return 5


def plan(part, voices):
    out = []
    for l in part["lines"]:
        voice = voices[l["who"]]
        said = ""
        for p in re.split(r"(\[pause[^\]]*\])", l["text"], flags=re.I):
            if re.match(r"^\[pause", p, re.I):
                out.append({"silence": pause_seconds(p, said)}); continue
            t = re.sub(r"\[[^\]]*\]", "", p).strip()
            if not t:
                continue
            out.append({"voice": voice, "text": t, "who": l["who"]})
            said += " " + t
        if re.match(r"^announcer$", l["who"], re.I) and not re.search(r"\[pause", l["text"], re.I):
            t = l["text"].lower()
            if re.search(r"you now have (half a minute|one minute|some time) to check", t) or "time to look at questions" in t:
                out.append({"silence": 60 if "one minute" in t else 30})
    return out


# ---------------- Kokoro
_pipes = {}
def pipe_for(voice):
    from kokoro import KPipeline
    code = "b" if voice.startswith("b") else "a"
    if code not in _pipes:
        _pipes[code] = KPipeline(lang_code=code, repo_id="hexgrad/Kokoro-82M")
    return _pipes[code]


def say(voice, text):
    import numpy as np
    chunks = []
    for _, _, audio in pipe_for(voice)(text, voice=voice, speed=SPEED):
        if audio is not None:
            chunks.append(audio.numpy() if hasattr(audio, "numpy") else np.asarray(audio))
    return np.concatenate(chunks) if chunks else np.zeros(0, dtype="float32")


def quiet(sec):
    import numpy as np
    return np.zeros(int(SR * sec), dtype="float32")


def save(path, audio):
    import soundfile as sf
    try:
        sf.write(str(path), audio, SR, format="MP3")
        return path
    except Exception:
        wav = path.with_suffix(".wav")       # older sound library: save as WAV instead
        sf.write(str(wav), audio, SR)
        return wav


def render(items):
    import numpy as np
    bufs = []
    for k, it in enumerate(items):
        if "silence" in it:
            bufs.append(quiet(it["silence"])); continue
        bufs.append(say(it["voice"], it["text"]))
        bufs.append(quiet(GAP))
        if k % 10 == 0:
            print(".", end="", flush=True)
    return np.concatenate(bufs) if bufs else quiet(1)


def main():
    over = settings()
    if "--setup" in args or "--sample" in args:
        out = HERE / "audio" / "voice-samples"
        out.mkdir(parents=True, exist_ok=True)
        lines = {"bm_george": "Good morning. This is the announcer of your IELTS Listening test.",
                 "bm_fable": "Hello, I'd like to book a table for four people on Saturday evening, please.",
                 "bm_lewis": "The library is on the second floor, just next to the computer room.",
                 "bm_daniel": "Our next speaker will talk about the history of the local museum.",
                 "bf_emma": "Of course. Could you give me your surname and a contact number?",
                 "bf_isabella": "The course starts on the fifteenth of March and lasts for ten weeks.",
                 "bf_alice": "Please remember to bring your student card to every lecture.",
                 "bf_lily": "I think the second option is better, because it's much cheaper."}
        voices = ["bm_george", "bf_emma"] if "--setup" in args else list(lines)
        for v in voices:
            p = save(out / f"{v}.mp3", say(v, lines[v]))
            print(f"  {v:12} -> {p.relative_to(HERE)}")
        print("Setup done." if "--setup" in args else "Samples done. Listen to them in audio\\voice-samples.")
        return
    if not inputs:
        print("Usage: python make_audio_kokoro.py <listening-test.txt> [--check]")
        sys.exit(1)
    for file in inputs:
        name = Path(file).stem
        parts = parse(Path(file).read_text(encoding="utf-8"))
        if not parts:
            print(f'{file}: no "PART 1" headings found.'); continue
        print(f"\n=== {name}: {len(parts)} parts")
        out_dir = HERE / "audio" / name
        if not CHECK:
            out_dir.mkdir(parents=True, exist_ok=True)
        whole, total = [], 0
        for part in parts:
            voices = choose_voices(part, over)
            items = plan(part, voices)
            words = sum(len(i["text"].split()) for i in items if "text" in i)
            pauses = sum(i["silence"] for i in items if "silence" in i)
            est = round(words / 2.4 + pauses + len(items) * GAP)
            total += est
            print(f"Part {part['n']}: {len(part['lines'])} lines, {words} words, {pauses}s of pauses, about {est // 60}m {est % 60}s")
            for who, v in voices.items():
                print(f"   {who:14} -> {v}")
            if CHECK:
                continue
            print("   making audio ", end="", flush=True)
            audio = render(items)
            p = save(out_dir / f"part{part['n']}.mp3", audio)
            whole += [audio, quiet(3)]
            print(f" done ({p.name}, {len(audio) / SR / 60:.1f} min)")
        print(f"Whole test: about {total // 60} min {total % 60}s (IELTS: 22-25 min of speech + pauses)")
        if not CHECK:
            import numpy as np
            p = save(out_dir / f"{name}-full.mp3", np.concatenate(whole))
            print(f"OK. Saved in audio\\{name}\\ (part1-{len(parts)} and {p.name})")


if __name__ == "__main__":
    main()
