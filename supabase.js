
import { auth } from "./firebase.js";

export const SUPABASE_URL =
  "https://jngujnogccvokneubrwx.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_n1KMarjYpen3vyp6T96R3Q__UYDAVCe";

const FUNCTION_URL =
  `${SUPABASE_URL}/functions/v1/english-achievers-storage`;

// Security: only real PDF, JPG and PNG files (checked by their first bytes,
// not just the name) up to 10 MB may be uploaded.
const UPLOAD_MAX = 10 * 1024 * 1024;
const MAGIC = [
  { type: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46] },             // %PDF
  { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff] }
];
export async function checkUpload(file) {
  if (!file || typeof file.size !== "number") throw new Error("No file selected.");
  if (file.size === 0) throw new Error("The selected file is empty.");
  if (file.size > UPLOAD_MAX) throw new Error((file.name || "File") + " is larger than 10 MB.");
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const kind = MAGIC.find(m => m.bytes.every((b, i) => head[i] === b));
  if (!kind) throw new Error("Only real PDF, JPG and PNG files can be uploaded.");
  const ext = String(file.name || "").toLowerCase().split(".").pop();
  const okExt = { "application/pdf": ["pdf"], "image/png": ["png"], "image/jpeg": ["jpg", "jpeg"] }[kind.type];
  if (file.name && !okExt.includes(ext)) throw new Error("The file name does not match its type (" + ext + ").");
  return kind.type;
}

export async function callStorageFunction({
  action,
  data = {},
  file = null
}) {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please login first.");
  }

  const token = await user.getIdToken();

  const headers = {
    "apikey": SUPABASE_PUBLISHABLE_KEY,
    "Authorization": `Bearer ${token}`
  };

  let body;

  if (file) {
    await checkUpload(file);
    body = new FormData();

    body.append("action", action);

    Object.entries(data).forEach(([key, value]) => {
      body.append(key, String(value));
    });

    body.append("file", file);
  } else {
    headers["Content-Type"] = "application/json";

    body = JSON.stringify({
      action,
      ...data
    });
  }

  const result = await fetch(FUNCTION_URL, {
    method: "POST",
    headers,
    body
  });

  const responseData = await result.json();

  if (!result.ok || !responseData.success) {
    throw new Error(
      responseData.error || "Storage request failed."
    );
  }

  return responseData;
}
