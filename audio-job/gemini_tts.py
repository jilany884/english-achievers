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

FEMALE = ["Kore", "Aoede", "Leda", "Despina", "Erinome", "Sulafat", "Achernar", "Gacrux",
          "Callirrhoe", "Autonoe", "Laomedeia", "Vindemiatrix", "Zephyr", "Pulcherrima"]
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
    for k, (label, desc) in enumerate(speakers):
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
    for label, desc in speakers:
        m = re.search(r"\(\s*(?:(?:Dr|Mr|Mrs|Ms|Miss|Prof|Professor)\.?\s+)?([A-Za-z]+)", desc or "", re.I)
        if m:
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


def _cache_name(model, piece, voices, style):
    raw = "v2|" + model + "|" + style + "|" + "|".join(f"{w}={voices[w]}:{t}" for w, t in piece)
    return "kokoro/cache/" + hashlib.sha256(raw.encode()).hexdigest()[:40] + ".pcm"


def _to_audio(pcm):
    return np.frombuffer(pcm, dtype="<i2").astype("float32") / 32768.0


def _request(model, piece, voices, style):
    who = sorted({w for w, _ in piece}, key=[w for w, _ in piece].index)
    alias = {w: _alias(w) for w in who}
    if len(set(alias.values())) < len(who):
        alias = {w: f"Speaker{k + 1}" for k, w in enumerate(who)}
    body_text = "\n".join(f"{alias[w]}: {t}" for w, t in piece)
    prompt = (
        "Read this IELTS Listening recording aloud exactly as written: do not add, drop or change any words, "
        "numbers or spellings. Use natural British English accents and sound like real people in an unscripted, "
        "relaxed situation: natural pace, small pauses where people think, normal reactions to each other, "
        "and clear speech, as in a Cambridge IELTS recording.\n" + style + "\n\n" +
        ("TRANSCRIPT:\n" if len(who) > 1 else "") + body_text
    )
    if len(who) > 1:
        prompt = prompt.replace("TRANSCRIPT:\n", "There are exactly two speakers: " + " and ".join(
            f"{alias[w]} ({GENDER.get(voices[w], '')} voice)" for w in who) +
            ". Keep each speaker's own voice for every one of their lines.\n\nTRANSCRIPT:\n")
        speech = {"multiSpeakerVoiceConfig": {"speakerVoiceConfigs": [
            {"speaker": alias[w], "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voices[w]}}} for w in who]}}
    else:
        prompt = prompt.replace(body_text, "\n".join(t for _, t in piece))
        speech = {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voices[who[0]]}}}
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": speech}}
    return requests.post(f"{API}/models/{model}:generateContent", headers=_h(), json=body, timeout=300)


_last = [0.0]
_spent = set()
def synth(piece, voices, style, cache_get, cache_put):
    """One piece (<= 2 speakers) -> float32 audio at 24 kHz. Raises QuotaError when today's quota is gone."""
    ms = models()
    for name in [_cache_name(m, piece, voices, style) for m in ms]:
        hit = cache_get(name)
        if hit:
            return _to_audio(hit)
    bad = []
    for model in ms:
        if model in _spent:                                  # today's quota of this model is used up
            continue
        tries = 0
        while True:
            wait = 21 - (time.time() - _last[0])          # free tier: about 3 requests a minute
            if wait > 0:
                time.sleep(wait)
            _last[0] = time.time()
            r = _request(model, piece, voices, style)
            if r.status_code == 200:
                try:
                    data = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]["data"]
                except Exception:  # noqa: BLE001
                    tries += 1
                    if tries < 3:
                        continue
                    bad.append(f"{model}: no audio in the answer")
                    break
                pcm = base64.b64decode(data)
                cache_put(_cache_name(model, piece, voices, style), pcm)
                return _to_audio(pcm)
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
