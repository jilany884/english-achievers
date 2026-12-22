# English Achievers – makes Listening recordings on GitHub (see .github/workflows/make-audio.yml)
# 1. Admin pastes a test file in the app (Admin > Listening) -> audioJobs/{id} status "queued"
# 2. The notify job (every 10 min) sees it, marks it "starting" and starts this workflow
# 3. This script makes ONE recording for the whole test with Kokoro (all parts in a row,
#    with the reading/checking pauses), uploads it to Supabase (listening-audio bucket,
#    public) and writes the link + where each part starts back to the job.
#    With GEMINI_API_KEY set, the conversations are made with Gemini TTS (natural voices)
#    and only the Announcer with Kokoro. When the free Gemini quota for the day runs out,
#    the job waits ("waiting") and goes on the next day from the pieces already made.
# Secrets: FIREBASE_SERVICE_ACCOUNT, SUPABASE_SERVICE_KEY, GEMINI_API_KEY (GitHub Secrets only).
import random
import re
import json
import os
import sys
import time
import traceback
from pathlib import Path

import requests
import firebase_admin
from firebase_admin import credentials, firestore

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_audio_kokoro as K  # noqa: E402
import gemini_tts as G  # noqa: E402
import edge_voice as E  # noqa: E402

SUPA_URL = os.environ.get("SUPABASE_URL", "https://jngujnogccvokneubrwx.supabase.co")
SUPA_KEY = os.environ.get("SUPABASE_SERVICE_KEY", "")
BUCKET = "listening-audio"

firebase_admin.initialize_app(credentials.Certificate(json.loads(os.environ["FIREBASE_SERVICE_ACCOUNT"])))
db = firestore.client()


def headers(extra=None):
    h = {"apikey": SUPA_KEY} if SUPA_KEY.startswith("sb_") else {"apikey": SUPA_KEY, "Authorization": "Bearer " + SUPA_KEY}
    h.update(extra or {})
    return h


def upload(path, file):
    with open(file, "rb") as f:
        r = requests.post(f"{SUPA_URL}/storage/v1/object/{BUCKET}/{path}",
                          headers=headers({"Content-Type": "audio/mpeg", "x-upsert": "true", "cache-control": "31536000"}),
                          data=f, timeout=300)
    if r.status_code >= 300:
        raise RuntimeError(f"Upload failed (HTTP {r.status_code}): {r.text[:200]}")
    return f"{SUPA_URL}/storage/v1/object/public/{BUCKET}/{path}"


def cache_get(name):
    try:
        r = requests.get(f"{SUPA_URL}/storage/v1/object/{BUCKET}/{name}", headers=headers(), timeout=60)
        return r.content if r.status_code == 200 and r.content else None
    except Exception:  # noqa: BLE001
        return None


def cache_put(name, data):
    try:
        # the bucket takes only audio types, so the raw sound is sent as audio/wav
        r = requests.post(f"{SUPA_URL}/storage/v1/object/{BUCKET}/{name}",
                          headers=headers({"Content-Type": "audio/wav", "x-upsert": "true"}),
                          data=data, timeout=120)
        if r.status_code >= 300:
            print("cache upload failed:", r.status_code, r.text[:160])
    except Exception as e:  # noqa: BLE001
        print("cache upload failed:", e)


def cache_clean(days=3):
    """Kept pieces are only for making the same test again soon: remove those older than `days`."""
    import datetime as dt
    try:
        r = requests.post(f"{SUPA_URL}/storage/v1/object/list/{BUCKET}", headers=headers({"Content-Type": "application/json"}),
                          json={"prefix": "kokoro/cache/", "limit": 1000}, timeout=60)
        limit = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)
        old = [f"kokoro/cache/{f['name']}" for f in r.json()
               if re.fullmatch(r"[0-9a-f]{40}\.pcm", f["name"]) and
               dt.datetime.fromisoformat(f["created_at"].replace("Z", "+00:00")) < limit]
        if old:
            requests.delete(f"{SUPA_URL}/storage/v1/object/{BUCKET}", headers=headers({"Content-Type": "application/json"}),
                            json={"prefixes": old}, timeout=60)
            print(f"Removed {len(old)} old kept pieces")
    except Exception as e:  # noqa: BLE001
        print("cache clean-up skipped:", e)


def render_gemini(part, items, shift, progress):
    """Announcer (and pauses) with Kokoro, every run of other speakers with Gemini."""
    import numpy as np
    desc = {s["label"]: s["desc"] for s in part["speakers"]}
    people = []
    for it in items:
        w = it.get("who")
        if w and not re.match(r"^announcer$", w, re.I) and w not in people:
            people.append(w)
    G.set_names([(s["label"], s["desc"]) for s in part["speakers"]])
    voices = G.pick_voices([(w, desc.get(w, "")) for w in people], shift + part["n"] * 5)
    print("   Gemini voices:", voices)
    style = "Speakers: " + "; ".join(f"{w} – {desc.get(w, 'British')}" for w in people)
    bufs, run = [], []

    def flush():
        if not run:
            return
        pieces = G._chunks(run, limit=1800)       # shorter pieces: Gemini keeps the two voices apart better
        for k, piece in enumerate(pieces):
            progress(f"conversation piece {k + 1} of {len(pieces)}")
            bufs.append(G.level(G.synth(piece, voices, style, cache_get, cache_put)))
            bufs.append(K.quiet(0.35))
        run.clear()

    for it in items:
        if "silence" in it:
            flush(); bufs.append(K.quiet(it["silence"])); continue
        if re.match(r"^announcer$", it["who"], re.I):
            flush(); bufs.append(G.level(K.say(it["voice"], it["text"]))); bufs.append(K.quiet(K.GAP)); continue
        run.append((it["who"], it["text"]))
    flush()
    return np.concatenate(bufs) if bufs else K.quiet(1)


def render_edge(part, items, shift):
    """Every line with Edge's neural voices (Announcer: Ryan), in order, with natural gaps."""
    import numpy as np
    speakers = [(sp["label"], sp["desc"]) for sp in part["speakers"]]
    for it in items:
        w = it.get("who")
        if w and w not in [x for x, _ in speakers]:
            speakers.append((w, ""))
    voices = E.pick_voices(speakers, shift + part["n"])
    print("   Edge voices:", voices)
    rng = random.Random(shift + part["n"])
    bufs, prev = [], None
    for it in items:
        if "silence" in it:
            bufs.append(K.quiet(it["silence"])); prev = None; continue
        if prev:
            bufs.append(K.quiet(E.gap(prev[0], it["who"], prev[1], rng)))
        bufs.append(G.level(E.say(it["text"], voices[it["who"]])))
        prev = (it["who"], it["text"])
    bufs.append(K.quiet(0.5))
    return np.concatenate(bufs)


def engine_of(text):
    m = re.search(r"^#ENGINE=(\w+)", text, re.M)
    e = (m.group(1).lower() if m else "edge")
    return e if e in ("edge", "gemini", "kokoro") else "edge"


def make(job_id, ref, text):
    parts = K.parse(text)
    if not parts:
        raise RuntimeError('No "PART 1" headings found. Paste the whole test file, with the ##### lines around each PART.')
    pieces, out_parts, t = [], [], 0.0
    engine = engine_of(text)
    print("Engine:", engine)
    # Different voices for every test: a random announcer for the whole test,
    # and a random turn of the speaker voices
    # (seeded by the job, so a job that waits for tomorrow's quota keeps the same voices)
    # seeded by the test text: the same test always gets the same voices, so a test made again
    # reuses the pieces already made (fewer requests); a different test gets different voices
    import hashlib
    body = re.sub(r"^#ENGINE=\w+\n", "", text)
    rng = random.Random(hashlib.sha256(body.encode()).hexdigest())
    shift = rng.randrange(1000)
    over = {"Announcer": rng.choice(K.MALE)}
    for part in parts:
        msg = f"Making Part {part['n']} of {len(parts)}"
        ref.update({"progress": msg + "…"})
        voices = K.choose_voices(part, over, shift)
        items = K.plan(part, voices)
        audio = None
        if engine == "edge":
            try:
                audio = render_edge(part, items, shift)
            except Exception as e:  # noqa: BLE001
                print("Edge voices failed, using Kokoro:", e)
                ref.update({"progress": f"{msg}: Edge voices failed, using Kokoro…"})
        elif engine == "gemini" and G.enabled():
            audio = render_gemini(part, items, shift, lambda m, msg=msg: ref.update({"progress": f"{msg}: {m}…"}))
        if audio is None:
            audio = K.render(items)
        out_parts.append({
            "n": part["n"], "start": round(t, 1),
            "transcript": "\n".join(f"{l['who']}: {l['text']}" for l in part["lines"])[:20000]
        })
        pieces += [audio, K.quiet(3)]
        t += len(audio) / K.SR + 3
    import numpy as np
    full = np.concatenate(pieces)
    ref.update({"progress": "Uploading…"})
    file = K.save(Path("/tmp") / f"{job_id}.mp3", full)
    if file.suffix != ".mp3":
        raise RuntimeError("Could not make an MP3 file on GitHub.")
    url = upload(f"kokoro/{job_id}.mp3", file)
    return url, round(len(full) / K.SR), out_parts


def main():
    if not SUPA_KEY:
        print("SUPABASE_SERVICE_KEY is missing")
    snap = db.collection("audioJobs").where("status", "in", ["starting", "queued"]).get()
    jobs = sorted(snap, key=lambda d: (d.to_dict().get("createdAt") or 0).timestamp() if d.to_dict().get("createdAt") else 0)
    if not jobs:
        print("No audio jobs.")
        return
    for d in jobs[:3]:
        ref = d.reference
        job = d.to_dict()
        print("Job", d.id, job.get("title", ""))
        ref.update({"status": "working", "startedAt": firestore.SERVER_TIMESTAMP, "progress": "Starting…", "error": ""})
        t0 = time.time()
        try:
            if not SUPA_KEY:
                raise RuntimeError("The GitHub secret SUPABASE_SERVICE_KEY is missing.")
            url, seconds, parts = make(d.id, ref, job.get("text", ""))
            ref.update({"status": "done", "url": url, "seconds": seconds, "parts": parts, "progress": "",
                        "finishedAt": firestore.SERVER_TIMESTAMP, "workSeconds": round(time.time() - t0)})
            print("Done", url, seconds, "s")
        except G.QuotaError as e:
            from datetime import datetime, timedelta, timezone
            nxt = datetime.now(timezone.utc).replace(hour=8, minute=15, second=0, microsecond=0)
            if nxt <= datetime.now(timezone.utc):
                nxt += timedelta(days=1)                       # Gemini's free quota resets at midnight Pacific time
            print("Quota:", e)
            ref.update({"status": "waiting", "retryAt": nxt,
                        "progress": "Today's free Gemini quota is used up. It goes on by itself after 2:15 pm "
                                    "(Bangladesh time); the parts already made are kept."})
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            ref.update({"status": "failed", "error": str(e)[:300], "progress": "", "finishedAt": firestore.SERVER_TIMESTAMP})
    cache_clean()


if __name__ == "__main__":
    main()
