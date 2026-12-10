export const SESSION_COOKIE_NAME = "lifehub_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days

const encoder = new TextEncoder();

export function timingSafeStringEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export async function computeSessionToken(
  passcode: string,
  secret?: string
): Promise<string> {
  const keyMaterial = secret?.trim() || passcode;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`lifehub-owner-session-v1:${passcode}`)
  );
  const bytes = new Uint8Array(sig);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function verifySessionToken(
  cookieValue: string | undefined,
  passcode: string,
  secret?: string
): Promise<boolean> {
  if (!cookieValue || !passcode) return false;
  const expected = await computeSessionToken(passcode, secret);
  return timingSafeStringEqual(cookieValue, expected);
}
