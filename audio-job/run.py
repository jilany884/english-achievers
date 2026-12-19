# English Achievers – makes Listening recordings on GitHub (see .github/workflows/make-audio.yml)
# 1. Admin pastes a test file in the app (Admin > Listening) -> audioJobs/{id} status "queued"
# 2. The notify job (every 10 min) sees it, marks it "starting" and starts this workflow
# 3. This script makes ONE recording for the whole test with Kokoro (all parts in a row,
#    with the reading/checking pauses), uploads it to Supabase (listening-audio bucket,
#    public) and writes the link + where each part starts back to the job.
# Secrets: FIREBASE_SERVICE_ACCOUNT, SUPABASE_SERVICE_KEY (GitHub Secrets only).
import random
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


def make(job_id, ref, text):
    parts = K.parse(text)
    if not parts:
        raise RuntimeError('No "PART 1" headings found. Paste the whole test file, with the ##### lines around each PART.')
    pieces, out_parts, t = [], [], 0.0
    # Different voices for every test: a random announcer for the whole test,
    # and a random turn of the speaker voices
    rng = random.SystemRandom()
    shift = rng.randrange(1000)
    over = {"Announcer": rng.choice(K.MALE)}
    for part in parts:
        ref.update({"progress": f"Making Part {part['n']} of {len(parts)}…"})
        voices = K.choose_voices(part, over, shift)
        audio = K.render(K.plan(part, voices))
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
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            ref.update({"status": "failed", "error": str(e)[:300], "progress": "", "finishedAt": firestore.SERVER_TIMESTAMP})


if __name__ == "__main__":
    main()
