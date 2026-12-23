# English Achievers – natural voices for the Listening conversations with Gemini TTS.
# The Announcer stays on Kokoro (it reads, like the real test); everyone else is made
# with Gemini, at most two speakers per request (a Gemini limit).
# Each finished piece is kept in Supabase (listening-audio/kokoro/cache/...), so when the
# free daily quota runs out, the next day's run goes on from where it stopped.
# Secret: GEMINI_API_KEY (GitHub Secrets only).
import base64
import hashlib
import io
import os
import re
import time

import numpy as np
import requests

API = "https://generativelanguage.googleapis.com/v1beta"
KEY = os.environ.get("GEMINI_API_KEY", "").strip()
SR = 24000

# (checked by ear in our tests: Despina, Aoede, Callirrhoe, Erinome, Achernar, Vindemiatrix, Leda;
#  Alnilam, Achird, Charon, Schedar)
FEMALE = ["Kore", "Aoede", "Leda", "Despina", "Erinome", "Sulafat", "Achernar", "Gacrux",
          "Callirrhoe", "Autonoe", "Laomedeia", "Vindemiatrix", "Zephyr"]
# (Pulcherrima is left out: it sounded like a man for a woman's part)
MALE = ["Charon", "Orus", "Iapetus", "Algieba", "Schedar", "Rasalgethi", "Alnilam", "Sadaltager",
        "Enceladus", "Umbriel", "Achird", "Algenib", "Fenrir", "Puck", "Zubenelgenubi", "Sadachbia"]


class QuotaError(Exception):
    """The free quota for today is used up."""


def enabled():
    return bool(KEY)


def _h():
    return {"x-goog-api-key": KEY, "Content-Type": "application/json"}


_models = None
def models():
    """Gemini TTS models this key can use, best first (Flash before Lite, newest first, no Pro)."""
    global _models
    if _models is not None:
        return _models
    want = os.environ.get("GEMINI_TTS_MODEL", "").strip()
    found = []
    try:
        r = requests.get(f"{API}/models", headers=_h(), params={"pageSize": 1000}, timeout=60)
        if r.status_code == 200:
            for m in r.json().get("models", []):
                n = m.get("name", "").replace("models/", "")
                if "tts" in n and "pro" not in n:
                    found.append(n)
        else:
            print("Could not list Gemini models:", r.status_code, r.text[:200])
    except Exception as e:  # noqa: BLE001
        print("Could not list Gemini models:", e)

    def rank(n):
        v = re.search(r"(\d+(?:\.\d+)?)", n)
        return ("lite" in n, -(float(v.group(1)) if v else 0), "preview" not in n)
    found.sort(key=rank)
    if not found:
        found = ["gemini-2.5-flash-preview-tts"]
    _models = ([want] if want else []) + [m for m in found if m != want]
    print("Gemini TTS models:", _models)
    return _models


def pick_voices(speakers, shift):
    """speakers: [(label, description)] -> {label: Gemini voice}; female/male from the description."""
    out, used = {}, set()
    # A script can name the voice: "… – Gemini voice: Despina" in the Speakers list
    every = {v.lower(): v for v in FEMALE + MALE + ["Pulcherrima"]}
    for label, desc in speakers:
        m = re.search(r"gemini voice:\s*([a-z]+)", (desc or "").lower())
        if m and m.group(1) in every:
            out[label] = every[m.group(1)]
            used.add(out[label])
    for k, (label, desc) in enumerate(speakers):
        if label in out:
            continue
        d = (desc or "").lower()
        female = (bool(re.search(r"\bfemale\b|\bwoman\b|\bgirl\b", d)) or
                  bool(re.match(r"^(woman|girl|mrs|ms|miss)\b", label, re.I))) and "male or female" not in d
        lst = FEMALE if female else MALE
        for j in range(len(lst)):
            v = lst[(shift + k * 3 + j) % len(lst)]
            if v not in used:
                break
        used.add(v)
        out[label] = v
    return out


GENDER = {v: "female" for v in FEMALE}
GENDER.update({v: "male" for v in MALE})
NAMES = {}          # label -> the person's first name from "--- Speakers" (e.g. Woman (Claire, ...) -> Claire)


def set_names(speakers):
    NAMES.clear()
    # Only for role labels (Woman, Man, Tutor…): a person already named (Leo, Amira) keeps the name.
    # The name must come before a comma or ")" – "(southern English, …)" is an accent, not a name.
    roles = r"^(woman|man|girl|boy|tutor|teacher|lecturer|speaker|guide|presenter|host|agent|officer|" \
            r"receptionist|student|manager|assistant|interviewer|customer|caller|narrator)\s*\d*$"
    for label, desc in speakers:
        if not re.match(roles, label.strip(), re.I):
            continue
        m = re.search(r"\(\s*(?:(?:Dr|Mr|Mrs|Ms|Miss|Prof|Professor)\.?\s+)?([A-Za-z]+)(?:\s+[A-Za-z]+)?\s*[,)]", desc or "", re.I)
        if m and m.group(1).lower() not in ("british", "american", "australian", "irish", "neutral",
                                            "southern", "northern", "scottish", "welsh", "midlands", "london"):
            NAMES[label] = m.group(1).capitalize()


def _alias(label):
    a = NAMES.get(label) or re.sub(r"[^A-Za-z]", "", label) or "Speaker"
    return a[:20]


def _chunks(lines, limit=3200):
    """Split [(who, text)] into pieces with at most two speakers and about `limit` characters."""
    out, cur, who, size = [], [], set(), 0
    for w, t in lines:
        if cur and ((w not in who and len(who) >= 2) or size + len(t) > limit):
            out.append(cur); cur, who, size = [], set(), 0
        cur.append((w, t)); who.add(w); size += len(t) + len(w) + 2
    if cur:
        out.append(cur)
    return out


def _cache_name(model, piece, voices, style, separate=False):
    one = len({w for w, _ in piece}) == 1
    raw = ("v5s|" if one else "v4|") + model + "|" + style + "|" + "|".join(f"{w}={voices[w]}:{t}" for w, t in piece)
    return "kokoro/cache/" + hashlib.sha256(raw.encode()).hexdigest()[:40] + ".pcm"


def _to_audio(pcm):
    return np.frombuffer(pcm, dtype="<i2").astype("float32") / 32768.0


def _request(model, piece, voices, style, separate=False):
    """Short lead-in only: Gemini TTS reads long instructions aloud."""
    who = sorted({w for w, _ in piece}, key=[w for w, _ in piece].index)
    alias = {w: _alias(w) for w in who}
    if len(set(alias.values())) < len(who):
        alias = {w: f"Speaker{k + 1}" for k, w in enumerate(who)}
    if len(who) > 1:
        a, b = (alias[w] for w in who)
        prompt = (f"Read this conversation between {a} and {b} in natural, relaxed British English:\n\n" +
                  "\n".join(f"{alias[w]}: {t}" for w, t in piece))
        speech = {"multiSpeakerVoiceConfig": {"speakerVoiceConfigs": [
            {"speaker": alias[w], "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voices[w]}}} for w in who]}}
    else:
        # one speaker: only the words – any lead-in ("Say in a … voice:") gets read aloud
        prompt = "\n".join(t for _, t in piece)
        speech = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voices[who[0]]}}}
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": speech}}
    return requests.post(f"{API}/models/{model}:generateContent", headers=_h(), json=body, timeout=300)


_last = [0.0]
_spent = set()
def _clean_pcm(data):
    """Only the sound itself. Newer models can send a WAV file, or put other data (not sound) after
    the speech; played as sound that is a short, loud crackle at the end of the piece."""
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        k = 12
        while k + 8 <= len(data):
            size = int.from_bytes(data[k + 4:k + 8], "little")
            if data[k:k + 4] == b"data":
                data = data[k + 8:k + 8 + size]
                break
            k += 8 + size + (size & 1)
    data = data[:len(data) // 2 * 2]
    a = _to_audio(data)
    hop = SR // 100                                       # 10 ms
    n = len(a) // hop
    first = max(0, n - 60)                                # look at the last 0.6 s
    for i in range(first, n - 3):
        w = a[i * hop:(i + 4) * hop]
        loud = float(np.sqrt(np.mean(w ** 2)))
        cross = float(np.mean(np.signbit(w[1:]) != np.signbit(w[:-1])))
        if loud > 0.42 and cross > 0.35:                  # far louder and rougher than any "s" sound
            print(f"   cut {(len(a) - i * hop) / SR:.2f} s of noise at the end")
            return data[:max(0, i * hop - hop) * 2]
    return data


class ShortError(Exception):
    """Gemini stopped in the middle: part of the text was never spoken."""


# Normal speech is 13-19 letters a second (measured on Tests C and E). Faster than this = text is missing.
MAX_RATE = 22.0


def complete(pcm, piece):
    """Is the recording long enough for its text?"""
    n = sum(len(t) for _, t in piece)
    if n < 60:
        return True
    sec = len(_trim(_to_audio(pcm[:len(pcm) // 2 * 2]))) / SR
    return sec > 0 and n / sec <= MAX_RATE


def synth(piece, voices, style, cache_get, cache_put):
    """One piece (<= 2 speakers, Gemini multi-speaker) -> float32 audio at 24 kHz."""
    try:
        pcm, model, cached = _call(piece, voices, style, cache_get)
    except ShortError:
        if len(piece) < 2:
            raise RuntimeError("Gemini keeps leaving out part of the text: " + piece[0][1][:80])
        half = len(piece) // 2
        print(f"   still incomplete: {len(piece)} lines made in two halves")
        return np.concatenate([synth(piece[:half], voices, style, cache_get, cache_put),
                               np.zeros(int(SR * 0.35), dtype="float32"),
                               synth(piece[half:], voices, style, cache_get, cache_put)])
    print(f"   {model}: {len(piece)} lines ({', '.join(sorted({_alias(w) for w, _ in piece}))}){' (kept copy)' if cached else ''}")
    if not cached:
        cache_put(_cache_name(model, piece, voices, style), pcm)
    return _to_audio(pcm)


def _trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    if not len(idx):
        return a[:0]
    return a[max(0, idx[0] - int(SR * 0.03)):idx[-1] + int(SR * 0.08)]


def _split(audio, texts):
    """Cut one speaker's recording of several lines at the silences between them; None if unsure."""
    n = len(texts)
    if n == 1:
        return [_trim(audio)]
    hop = int(SR * 0.02)
    rms = np.array([np.sqrt(np.mean(audio[i:i + hop] ** 2)) for i in range(0, len(audio) - hop, hop)])
    if not len(rms):
        return None
    thr = max(0.004, float(np.percentile(rms, 95)) * 0.06)
    quiet, runs, start = rms < thr, [], None
    for i, q in enumerate(quiet):
        if q and start is None:
            start = i
        if not q and start is not None:
            if start > 0 and i - start >= 23:                 # 0.46 s or more, not at the very start
                runs.append((i - start, start, i))
            start = None
    if len(runs) < n - 1:
        return None
    cuts = sorted(sorted(runs, reverse=True)[:n - 1], key=lambda r: r[1])
    bounds = [0] + [((a + b) // 2) * hop for _, a, b in cuts] + [len(audio)]
    segs = [_trim(audio[bounds[k]:bounds[k + 1]]) for k in range(n)]
    rates = [len(s) / SR / max(8, len(t)) for s, t in zip(segs, texts)]
    mid = float(np.median(rates))
    if mid <= 0 or any(r < mid * 0.4 or r > mid * 2.5 for r in rates):
        return None
    return segs


def speak_lines(lines, voices, style, cache_get, cache_put, depth=0):
    """lines: [(who, text)] of ONE speaker -> one audio per line (always the right voice)."""
    texts = [t for _, t in lines]
    pcm, model, cached = _call(lines, voices, style, cache_get, separate=True)
    segs = _split(_to_audio(pcm), texts)
    if segs is not None:
        print(f"   {model}: {lines[0][0]}, {len(lines)} line(s){' (kept copy)' if cached else ''}")
        if not cached:
            cache_put(_cache_name(model, lines, voices, style, True), pcm)
        return segs
    half = len(lines) // 2
    print(f"   could not cut {len(lines)} lines apart: in two halves")
    return (speak_lines(lines[:half], voices, style, cache_get, cache_put, depth + 1) +
            speak_lines(lines[half:], voices, style, cache_get, cache_put, depth + 1))


def conversation(run, voices, style, cache_get, cache_put, progress=lambda m: None, limit=2200):
    """A run of turns [(who, text)] -> audio. Each person is made on their own (so a man never gets
    a woman's voice), then the turns are put back in order with short natural gaps."""
    import random
    order = []
    for w, _ in run:
        if w not in order:
            order.append(w)
    got = {}
    jobs = []
    for w in order:
        idx = [i for i, (x, _) in enumerate(run) if x == w]
        cur, size = [], 0
        for i in idx:
            if cur and size + len(run[i][1]) > limit:
                jobs.append(cur); cur, size = [], 0
            cur.append(i); size += len(run[i][1])
        if cur:
            jobs.append(cur)
    for k, idx in enumerate(jobs):
        progress(f"voice {k + 1} of {len(jobs)}")
        for i, a in zip(idx, speak_lines([run[i] for i in idx], voices, style, cache_get, cache_put)):
            got[i] = a
    rng = random.Random(len(run))
    out = []
    for i, (w, t) in enumerate(run):
        out.append(got[i])
        if i < len(run) - 1:
            same = run[i + 1][0] == w
            out.append(np.zeros(int(SR * (0.35 if same else rng.uniform(0.22, 0.5))), dtype="float32"))
    return np.concatenate(out) if out else np.zeros(SR, dtype="float32")


def _call(piece, voices, style, cache_get, separate=False):
    """One request (or the kept copy) -> (pcm, model, from_cache). Raises QuotaError when today's quota is gone."""
    ms = models()
    for m in ms:
        hit = cache_get(_cache_name(m, piece, voices, style, separate))
        if hit and complete(hit, piece):
            return hit, m, True
        if hit:
            print(f"   {m}: the kept copy is incomplete, making it again")
    bad, short = [], 0
    for model in ms:
        if model in _spent:                                  # today's quota of this model is used up
            continue
        tries = 0
        while True:
            wait = 21 - (time.time() - _last[0])          # free tier: about 3 requests a minute
            if wait > 0:
                time.sleep(wait)
            _last[0] = time.time()
            r = _request(model, piece, voices, style, separate)
            if r.status_code == 200:
                try:
                    data = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
                except Exception:  # noqa: BLE001
                    tries += 1
                    if tries < 3:
                        continue
                    bad.append(f"{model}: no audio in the answer")
                    break
                pcm = _clean_pcm(base64.b64decode(data))
                if complete(pcm, piece):
                    return pcm, model, False
                short += 1
                print(f"   {model}: part of the text is missing (try {short})")
                if short < 2:
                    continue
                raise ShortError()
            txt = r.text[:600]
            if r.status_code == 429:
                if "limit: 0" in txt or re.search(r"limit\"?:\s*0\b", txt):
                    bad.append(f"{model}: no free quota"); break           # this model is not free: next one
                if "PerDay" in txt or "per day" in txt.lower():
                    _spent.add(model)                         # every model has its own free quota: try the next one
                    bad.append(f"{model}: daily quota used up"); break
                tries += 1
                if tries <= 4:
                    m = re.search(r"retryDelay\"?:\s*\"(\d+)", txt)
                    time.sleep(int(m.group(1)) + 2 if m else 60)
                    continue
                _spent.add(model)
                bad.append(f"{model}: too many requests"); break
            if r.status_code in (500, 503, 504) and tries < 3:
                tries += 1; time.sleep(20); continue
            bad.append(f"{model}: HTTP {r.status_code} {txt[:160]}")
            break
    if all(re.search(r"no free quota|quota used up|too many requests", b) for b in bad):
        raise QuotaError("; ".join(bad))
    raise RuntimeError("Gemini could not make the audio. " + " | ".join(bad)[:400])


def level(audio, target=0.08):
    """Same loudness for every piece (RMS), without clipping."""
    if not len(audio):
        return audio
    rms = float(np.sqrt(np.mean(audio ** 2))) or 1e-6
    out = audio * (target / rms)
    peak = float(np.max(np.abs(out))) or 1.0
    return out / peak * 0.97 if peak > 0.97 else out
