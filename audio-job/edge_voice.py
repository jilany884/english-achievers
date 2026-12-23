# English Achievers – Listening voices with Microsoft Edge's free neural voices (edge-tts).
# Same voices as Azure (Ryan, Sonia, Libby, Thomas...), no account, no key, no daily quota.
# Every line is made on its own, so a speaker always keeps the right voice and the text is
# read exactly as written. edge-tts is not an official Microsoft service: if it stops
# working, run.py falls back to Kokoro.
import asyncio
import io
import random
import re

import numpy as np

SR = 24000
ANNOUNCER = "en-GB-RyanNeural"
MALE = {"gb": ["en-GB-ThomasNeural", "en-GB-RyanNeural"], "au": ["en-AU-WilliamNeural"],
        "ie": ["en-IE-ConnorNeural"], "nz": ["en-NZ-MitchellNeural"], "us": ["en-US-GuyNeural"]}
FEMALE = {"gb": ["en-GB-SoniaNeural", "en-GB-LibbyNeural"], "au": ["en-AU-NatashaNeural"],
          "ie": ["en-IE-EmilyNeural"], "nz": ["en-NZ-MollyNeural"], "us": ["en-US-JennyNeural"]}
# when a part has more people of one sex than British voices, these come next
MORE = ["ie", "au", "nz"]


def _accent(desc):
    d = (desc or "").lower()
    if "australian" in d:
        return "au"
    if "irish" in d:
        return "ie"
    if "new zealand" in d:
        return "nz"
    if "american" in d:
        return "us"
    return "gb"


def pick_voices(speakers, shift=0, announcer=ANNOUNCER):
    """speakers: [(label, description)] -> {label: Edge voice}. Different people get different voices."""
    out, used = {}, {announcer}
    for k, (label, desc) in enumerate(speakers):
        if re.match(r"^announcer$", label, re.I):
            out[label] = announcer
            continue
        d = (desc or "").lower()
        female = (bool(re.search(r"\bfemale\b|\bwoman\b|\bgirl\b", d)) or
                  bool(re.match(r"^(woman|girl|mrs|ms|miss)\b", label, re.I))) and "male or female" not in d
        pool = FEMALE if female else MALE
        acc = _accent(desc)
        order = pool[acc][(shift + k) % len(pool[acc]):] + pool[acc][:(shift + k) % len(pool[acc])]
        order += [v for a in MORE for v in pool[a]]
        v = next((x for x in order if x not in used), order[0])
        used.add(v)
        out[label] = v
    return out


async def _say(text, voice, rate):
    import edge_tts
    buf = io.BytesIO()
    com = edge_tts.Communicate(text, voice, rate=rate)
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            buf.write(chunk["data"])
    return buf.getvalue()


def say(text, voice, rate="-3%"):
    """One line -> float32 audio at 24 kHz (MP3 from Edge, decoded)."""
    import soundfile as sf
    last = None
    for attempt in range(4):
        try:
            mp3 = asyncio.run(_say(text, voice, rate))
            if mp3:
                audio, sr = sf.read(io.BytesIO(mp3), dtype="float32")
                if audio.ndim > 1:
                    audio = audio.mean(axis=1)
                if sr != SR:
                    x = np.linspace(0, len(audio) - 1, int(len(audio) * SR / sr))
                    audio = np.interp(x, np.arange(len(audio)), audio).astype("float32")
                return _trim(audio)
        except Exception as e:  # noqa: BLE001
            last = e
        import time
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"Edge voice failed: {last}")


def _trim(a, thr=0.008):
    idx = np.where(np.abs(a) > thr)[0]
    if not len(idx):
        return a
    return a[max(0, idx[0] - int(SR * 0.03)):idx[-1] + int(SR * 0.08)]


def gap(prev_who, next_who, prev_text, rng):
    """Natural silence between two lines: quick answers, a little longer after a long turn."""
    if prev_who == next_who:
        return 0.45
    base = rng.uniform(0.22, 0.45)
    if prev_text.rstrip().endswith("?"):
        base -= 0.05
    if len(prev_text) > 160:
        base += 0.1
    return max(0.15, base)
