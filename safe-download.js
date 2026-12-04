// =====================================================
// ENGLISH ACHIEVERS
// SAFE FILE DOWNLOADS
// Some app previews (such as Acode's) crash when a page
// downloads a file. This asks first and offers safe options.
// =====================================================

const realClick = HTMLAnchorElement.prototype.click;

function closeSheet() {
  const old = document.getElementById("downloadSheet");
  if (old) old.remove();
}

async function blobText(url) {
  const response = await fetch(url);
  return await response.text();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

function sheetButton(parent, label, background, color) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.cssText =
    "width:100%;padding:13px;margin:6px 0;border:0;border-radius:9px;" +
    "font-weight:bold;background:" + background + ";color:" + color;
  parent.appendChild(button);
  return button;
}

function showSheet(link) {
  closeSheet();

  const url = link.href;
  const name = link.download || "file";

  const overlay = document.createElement("div");
  overlay.id = "downloadSheet";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:10000;background:rgba(17,26,48,.55);" +
    "display:flex;align-items:flex-end;justify-content:center";

  const sheet = document.createElement("div");
  sheet.style.cssText =
    "width:100%;max-width:650px;background:#fff;color:#17233B;" +
    "border-radius:16px 16px 0 0;padding:18px 16px " +
    "calc(18px + env(safe-area-inset-bottom))";
  overlay.appendChild(sheet);

  const title = document.createElement("h3");
  title.textContent = name + " is ready";
  title.style.margin = "0 0 6px";
  sheet.appendChild(title);

  const note = document.createElement("p");
  note.textContent =
    "Inside Acode's preview, use Copy or Share. Download works in " +
    "Chrome and other normal browsers.";
  note.style.cssText = "color:#65718A;font-size:13px;line-height:1.5;margin:0 0 8px";
  sheet.appendChild(note);

  const status = document.createElement("p");
  status.style.cssText = "font-size:13px;margin:6px 0;min-height:18px";

  const copy = sheetButton(sheet, "📋 Copy data", "#1746a2", "white");

  copy.addEventListener("click", async () => {
    try {
      const ok = await copyText(await blobText(url));
      status.style.color = ok ? "#16865B" : "#D34A4A";
      status.textContent = ok
        ? "✓ Copied. Paste it into Google Sheets, Excel or a notes app."
        : "Could not copy on this device. Try Share or Download.";
    } catch (error) {
      status.style.color = "#D34A4A";
      status.textContent = "Could not copy: " + error.message;
    }
  });

  if (navigator.share) {
    const share = sheetButton(sheet, "📤 Share file", "#E8EDFF", "#344A9A");

    share.addEventListener("click", async () => {
      try {
        const response = await fetch(url);
        const blob = await response.blob();
        const file = new File([blob], name, { type: blob.type });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: name });
        } else {
          await navigator.share({ title: name, text: await blob.text() });
        }

        closeSheet();
      } catch (error) {
        if (error.name !== "AbortError") {
          status.style.color = "#D34A4A";
          status.textContent = "Sharing is not available here.";
        }
      }
    });
  }

  const download = sheetButton(
    sheet, "⬇ Download (Chrome only)", "#F5F7FB", "#17233B"
  );

  download.addEventListener("click", () => {
    closeSheet();
    realClick.call(link);
  });

  const cancel = sheetButton(sheet, "Cancel", "transparent", "#65718A");
  cancel.addEventListener("click", closeSheet);

  sheet.appendChild(status);

  overlay.addEventListener("click", event => {
    if (event.target === overlay) closeSheet();
  });

  document.body.appendChild(overlay);
}

HTMLAnchorElement.prototype.click = function () {
  if (this.hasAttribute("download") && this.href.startsWith("blob:")) {
    // Keep the file alive while the person chooses.
    const keep = this.cloneNode(true);
    showSheet(keep);
    return;
  }

  return realClick.call(this);
};

// Page code often frees the file after 5 seconds. Delay that
// so Copy, Share and Download still work while the sheet is open.
const realRevoke = URL.revokeObjectURL.bind(URL);

URL.revokeObjectURL = function (url) {
  setTimeout(() => realRevoke(url), 10 * 60 * 1000);
};
