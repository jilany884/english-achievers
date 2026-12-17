// =====================================================
// ENGLISH ACHIEVERS
// WRITING TASK 1 CHARTS – LIKE THE REAL IELTS PAPER
// - Admin uploads the chart / diagram / map straight from the
//   phone (or pastes a picture link). Pictures are kept in
//   Firestore ("taskImages"), so no Supabase or Drive is needed.
// - Students see an exam-paper layout: "WRITING TASK 1",
//   the time line, the question in a box, "Write at least
//   150 words", and the chart under it in full colour.
// - Tap the chart for full screen with zoom buttons (and pinch).
// - While typing, a "📊 Chart" button stays on screen so the
//   student can look at the chart at any time.
// =====================================================

import {
  db, doc, getDoc, setDoc, deleteDoc, serverTimestamp
} from "./firebase.js";

const CHUNK = 800000;          // characters per Firestore piece
const MAX_SIDE = 1800;         // keeps small labels sharp

// ---------- saving (raw Firestore so the activity log does not copy the picture)
let rawFirestore = null;
async function writeRaw(ref, data) {
  try {
    if (!rawFirestore) {
      rawFirestore = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js");
    }
    await rawFirestore.setDoc(ref, data);
  } catch (error) {
    if (error && error.code === "permission-denied") throw error;
    await setDoc(ref, data);
  }
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}

// Charts have thin lines and small numbers: keep them sharp.
// PNG is used when it is smaller, otherwise a high-quality JPEG.
async function prepareChart(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Please choose a picture (PNG or JPEG).");
  const url = await readFile(file);
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("This picture could not be opened."));
    i.src = url;
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL("image/png");
  const jpg = canvas.toDataURL("image/jpeg", 0.92);
  const best = png.length <= jpg.length * 1.3 ? png : jpg;
  if (best.length > CHUNK * 4) throw new Error("This picture is too big. Please use a smaller screenshot.");
  return best;
}

async function saveChart(dataUrl, uid) {
  const id = "img" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const chunks = Math.max(1, Math.ceil(dataUrl.length / CHUNK));
  for (let k = 0; k < chunks; k++) {
    await writeRaw(doc(db, "taskImages", id + "_" + k), {
      imageId: id,
      chunk: k,
      chunks,
      createdBy: uid,
      data: dataUrl.slice(k * CHUNK, (k + 1) * CHUNK),
      createdAt: serverTimestamp()
    });
  }
  return "fs:" + id + ":" + chunks;
}

// Listening / Reading: a map, plan or diagram is saved as soon as it is chosen
export async function uploadPicture(file, uid) {
  return saveChart(await prepareChart(file), uid);
}

// ---------- loading
const cache = new Map();

export function isStoredChart(url) {
  return typeof url === "string" && url.startsWith("fs:");
}

export async function chartSrc(url) {
  if (!url) return "";
  if (!isStoredChart(url)) return url;
  if (cache.has(url)) return cache.get(url);
  const [, id, n] = url.split(":");
  let data = "";
  for (let k = 0; k < (Number(n) || 1); k++) {
    const snap = await getDoc(doc(db, "taskImages", id + "_" + k));
    if (!snap.exists()) throw new Error("The chart was not found.");
    data += snap.data().data || "";
  }
  cache.set(url, data);
  return data;
}

export async function deleteChart(url) {
  if (!isStoredChart(url)) return;
  const [, id, n] = url.split(":");
  for (let k = 0; k < (Number(n) || 1); k++) {
    try { await deleteDoc(doc(db, "taskImages", id + "_" + k)); } catch (e) { /* already gone */ }
  }
}

// ---------- full screen viewer with zoom
export function openChartFull(src) {
  const layer = document.createElement("div");
  layer.style.cssText = "position:fixed;inset:0;z-index:10000;background:#1E2333;" +
    "overflow:auto;touch-action:pinch-zoom pan-x pan-y;padding:62px 10px 30px;box-sizing:border-box";

  const bar = document.createElement("div");
  bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:10001;display:flex;gap:8px;" +
    "align-items:center;padding:10px;background:#111A30;box-shadow:0 2px 10px rgba(0,0,0,.3)";
  const btn = (text) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.style.cssText = "padding:9px 13px;border:0;border-radius:18px;background:#fff;color:#17233B;" +
      "font-weight:bold;font-size:14px";
    bar.appendChild(b);
    return b;
  };
  const minus = btn("−");
  const level = document.createElement("span");
  level.style.cssText = "color:white;font-weight:bold;font-size:13px;min-width:44px;text-align:center";
  bar.appendChild(level);
  const plus = btn("+");
  const spacer = document.createElement("span");
  spacer.style.flex = "1";
  bar.appendChild(spacer);
  const close = btn("✕ Close");

  const big = document.createElement("img");
  big.src = src;
  big.alt = "Task 1 chart";
  big.style.cssText = "display:block;margin:0 auto;background:#fff;border-radius:4px;" +
    "box-shadow:0 4px 20px rgba(0,0,0,.4)";

  let zoom = 1;
  const draw = () => {
    big.style.width = (zoom * 100) + "%";
    big.style.maxWidth = zoom === 1 ? "1100px" : "none";
    level.textContent = Math.round(zoom * 100) + "%";
  };
  minus.addEventListener("click", () => { zoom = Math.max(1, zoom - 0.5); draw(); });
  plus.addEventListener("click", () => { zoom = Math.min(4, zoom + 0.5); draw(); });
  close.addEventListener("click", () => layer.remove());
  draw();

  const tip = document.createElement("p");
  tip.textContent = "Tip: turn your phone sideways to see wide charts better.";
  tip.style.cssText = "color:#B8C2D9;font-size:12px;text-align:center;margin:12px 0 0";

  layer.append(bar, big, tip);
  document.body.appendChild(layer);
}

// ---------- the chart on the question paper
export function showChart(parent, url, word = "chart") {
  const frame = document.createElement("div");
  frame.style.cssText = "margin:14px 0 4px;padding:10px;background:#fff;border:1px solid #D5DAE5;" +
    "border-radius:6px;text-align:center;min-height:60px";
  frame.textContent = "Loading the " + word + "...";
  frame.style.color = "#65718A";
  parent.appendChild(frame);

  const hint = document.createElement("p");
  hint.textContent = "🔍 Tap the " + word + " to open it full screen and zoom in";
  hint.style.cssText = "margin:4px 0 0;font-size:12px;color:#65718A";
  parent.appendChild(hint);

  chartSrc(url).then(src => {
    frame.textContent = "";
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Task 1 chart / diagram";
    img.style.cssText = "display:block;width:100%;height:auto;margin:0 auto;cursor:zoom-in";
    img.addEventListener("click", () => openChartFull(src));
    img.addEventListener("error", () => {
      frame.textContent = "⚠ The " + word + " could not load. Please tell your teacher.";
      frame.style.color = "#C0392B";
    });
    frame.appendChild(img);
  }).catch(error => {
    frame.textContent = "⚠ The " + word + " could not load: " + error.message;
    frame.style.color = "#C0392B";
  });
  return frame;
}

// Exam-paper layout for one writing task
// task: "task1" or "task2"
export function examPaper(parent, { taskNumber, minutes, minWords, prompt, imageUrl }) {
  const paper = document.createElement("div");
  paper.style.cssText = "background:#fff;color:#111;border:1px solid #D5DAE5;border-radius:10px;" +
    "padding:16px 14px;font-family:Arial,Helvetica,sans-serif;line-height:1.6";

  const h = document.createElement("p");
  h.textContent = "WRITING TASK " + taskNumber;
  h.style.cssText = "margin:0 0 10px;font-weight:bold;font-size:16px;letter-spacing:.5px";
  paper.appendChild(h);

  const time = document.createElement("p");
  time.textContent = "You should spend about " + minutes + " minutes on this task.";
  time.style.cssText = "margin:0 0 10px;font-size:15px";
  paper.appendChild(time);

  if (taskNumber === 2) {
    const intro = document.createElement("p");
    intro.textContent = "Write about the following topic:";
    intro.style.cssText = "margin:0 0 10px;font-size:15px";
    paper.appendChild(intro);
  }

  const box = document.createElement("div");
  box.textContent = prompt || "";
  box.style.cssText = "white-space:pre-wrap;border:1.5px solid #111;padding:12px;font-size:15px;" +
    (taskNumber === 2 ? "font-weight:bold;font-style:italic" : "font-weight:bold");
  paper.appendChild(box);

  const words = document.createElement("p");
  words.textContent = "Write at least " + minWords + " words.";
  words.style.cssText = "margin:12px 0 0;font-size:15px";
  paper.appendChild(words);

  if (imageUrl) showChart(paper, imageUrl);

  parent.appendChild(paper);

  // A chart button that stays on screen while the student types
  if (imageUrl) {
    const float = document.createElement("button");
    float.type = "button";
    float.textContent = "📊 Chart";
    float.style.cssText = "position:fixed;right:14px;bottom:86px;z-index:50;padding:12px 16px;" +
      "border:0;border-radius:24px;background:#C9A45C;color:#111A30;font-weight:bold;font-size:14px;" +
      "box-shadow:0 6px 18px rgba(0,0,0,.3)";
    float.addEventListener("click", async () => {
      try { openChartFull(await chartSrc(imageUrl)); } catch (e) { alert(e.message); }
    });
    parent.appendChild(float);
  }
  return paper;
}

// ---------- Admin: upload a chart from the phone, or paste a link
// Returns { get: async () => url-or-null, chosen: () => bool }
export function chartPicker(parent, currentUrl, me, labelText) {
  const wrap = document.createElement("div");
  wrap.style.cssText = "margin:7px 0 12px;padding:12px;border-radius:12px;background:#F5F7FB;" +
    "border:1px dashed #B9C3D8";
  parent.appendChild(wrap);

  const title = document.createElement("p");
  title.textContent = labelText || "📊 Task 1 chart / diagram / map (optional)";
  title.style.cssText = "margin:0 0 8px;font-weight:bold;color:#17233B";
  wrap.appendChild(title);

  const file = document.createElement("input");
  file.type = "file";
  file.accept = "image/*";
  file.style.cssText = "display:none";
  wrap.appendChild(file);

  const row = document.createElement("div");
  row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
  wrap.appendChild(row);
  const mk = (text, bg, fg) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.style.cssText = "padding:10px 12px;border:0;border-radius:8px;font-weight:bold;background:" + bg + ";color:" + fg;
    row.appendChild(b);
    return b;
  };
  const upload = mk("📤 Upload picture", "#1746A2", "#fff");
  const linkBtn = mk("🔗 Paste a link", "#E8EDFF", "#344A9A");
  const remove = mk("🗑 Remove", "#FDECEC", "#C0392B");

  const link = document.createElement("input");
  link.type = "url";
  link.placeholder = "https://... (.png / .jpg)";
  link.style.cssText = "display:none;width:100%;box-sizing:border-box;padding:12px;margin:8px 0 0";
  wrap.appendChild(link);

  const preview = document.createElement("div");
  preview.style.cssText = "margin-top:10px";
  wrap.appendChild(preview);

  const note = document.createElement("p");
  note.style.cssText = "margin:6px 0 0;font-size:12px;color:#65718A";
  wrap.appendChild(note);

  // state
  let url = currentUrl || "";
  let pendingData = "";

  function draw() {
    preview.innerHTML = "";
    remove.style.display = (url || pendingData) ? "inline-block" : "none";
    if (!url && !pendingData) {
      note.textContent = "Use a clear screenshot of the chart. It is shown to students " +
        "exactly like the IELTS question paper.";
      return;
    }
    const img = document.createElement("img");
    img.style.cssText = "max-width:100%;max-height:240px;display:block;border:1px solid #D5DAE5;" +
      "border-radius:6px;background:#fff";
    preview.appendChild(img);
    if (pendingData) {
      img.src = pendingData;
      note.textContent = "✓ Ready – it will be saved when you tap Create / Save. (" +
        Math.round(pendingData.length * 0.75 / 1024) + " KB)";
      note.style.color = "#16865B";
    } else {
      note.textContent = "Loading...";
      chartSrc(url).then(src => {
        img.src = src;
        note.textContent = "✓ Students will see this chart.";
        note.style.color = "#16865B";
      }).catch(e => { note.textContent = "✕ " + e.message; note.style.color = "#C0392B"; });
      img.addEventListener("error", () => {
        img.remove();
        note.textContent = "✕ This link is not a picture. Upload the picture instead.";
        note.style.color = "#C0392B";
      });
    }
  }

  upload.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    note.textContent = "Preparing the picture...";
    note.style.color = "#65718A";
    try {
      pendingData = await prepareChart(f);
      url = "";
      link.value = "";
      link.style.display = "none";
    } catch (e) {
      note.textContent = "✕ " + e.message;
      note.style.color = "#C0392B";
      return;
    }
    draw();
  });
  linkBtn.addEventListener("click", () => {
    link.style.display = link.style.display === "none" ? "block" : "none";
    if (link.style.display === "block") link.focus();
  });
  link.addEventListener("change", () => {
    const v = link.value.trim();
    if (v && !/^https?:\/\//.test(v)) { note.textContent = "✕ The link must start with https://"; return; }
    pendingData = "";
    url = v;
    draw();
  });
  remove.addEventListener("click", () => {
    pendingData = "";
    url = "";
    link.value = "";
    draw();
  });
  if (currentUrl && !isStoredChart(currentUrl)) link.value = currentUrl;
  draw();

  return {
    el: wrap,
    // Saves a new upload (if any) and gives the value for imageUrl
    async get() {
      if (pendingData) {
        note.textContent = "Uploading the chart...";
        url = await saveChart(pendingData, me && me.uid);
        pendingData = "";
      }
      return url || null;
    }
  };
}