// Makes file opening work on phones and explains storage errors.

const realOpen = window.open.bind(window);
const realFetch = window.fetch.bind(window);

// ---------- Show a tap-to-open bar when the browser blocks pop-ups ----------

function showOpenBar(link) {
  const old = document.getElementById("fileReadyBar");
  if (old) old.remove();

  const bar = document.createElement("div");
  bar.id = "fileReadyBar";
  bar.style.cssText =
    "position:fixed;left:12px;right:12px;bottom:88px;z-index:9999;" +
    "background:#111A30;color:white;padding:14px;border-radius:12px;" +
    "display:flex;gap:10px;align-items:center;justify-content:space-between;" +
    "box-shadow:0 6px 24px rgba(0,0,0,.35)";

  const text = document.createElement("span");
  text.textContent = "Your file is ready";
  text.style.fontWeight = "bold";

  const open = document.createElement("a");
  open.href = link;
  open.target = "_blank";
  open.rel = "noopener";
  open.textContent = "Open file";
  open.style.cssText =
    "background:#C9A45C;color:#111A30;padding:10px 14px;" +
    "border-radius:8px;font-weight:bold;text-decoration:none";
  open.addEventListener("click", () => setTimeout(() => bar.remove(), 300));

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "✕";
  close.style.cssText =
    "background:transparent;color:white;border:0;font-size:18px";
  close.addEventListener("click", () => bar.remove());

  bar.append(text, open, close);
  document.body.appendChild(bar);

  setTimeout(() => bar.remove(), 5 * 60 * 1000);
}

function openLink(link) {
  const opened = realOpen(link, "_blank");
  if (!opened) showOpenBar(link);
}

// A blank tab opened before the download starts gets blocked on phones.
// Hand back a stand-in and open the real file once the link is ready.
window.open = function (url, target, features) {
  if ((url === "" || url === undefined) && target === "_blank") {
    return {
      closed: false,
      close() {},
      location: {
        set href(value) {
          openLink(value);
        }
      }
    };
  }

  return realOpen(url, target, features);
};

// ---------- Explain "Failed to fetch" for storage requests ----------

window.fetch = async function (input, init) {
  try {
    return await realFetch(input, init);

  } catch (error) {
    const url = typeof input === "string" ? input : (input && input.url) || "";

    if (url.includes("/functions/v1/") && error instanceof TypeError) {
      let reachable = false;

      try {
        await realFetch(url, { method: "POST", mode: "no-cors", body: "x" });
        reachable = true;
      } catch (probeError) {
        reachable = false;
      }

      throw new Error(
        reachable
          ? "The storage server answered, but the browser blocked the " +
            "reply (CORS). The function probably returned an error " +
            "without CORS headers, such as a gateway 401 or a crash. " +
            "Check the function Logs and the Verify JWT setting."
          : "Cannot reach the storage server. Check your internet, " +
            "VPN, Brave Shields or an ad blocker."
      );
    }

    throw error;
  }
};