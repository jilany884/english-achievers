
import { auth } from "./firebase.js";

export const SUPABASE_URL =
  "https://jngujnogccvokneubrwx.supabase.co";

export const SUPABASE_PUBLISHABLE_KEY =
  "sb_publishable_n1KMarjYpen3vyp6T96R3Q__UYDAVCe";

const FUNCTION_URL =
  `${SUPABASE_URL}/functions/v1/english-achievers-storage`;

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
