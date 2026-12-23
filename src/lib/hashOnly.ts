export const HASH_ONLY_MARKER = "[OFFLINE VAULT - ZERO-UPLOAD HASH SEAL]";

export const HASH_ONLY_PLACEHOLDER =
  "[OFFLINE VAULT - ZERO-UPLOAD HASH SEAL]\n" +
  "No original text or file was uploaded to Proof of Thought™ servers.\n" +
  "The SHA-256 fingerprint above was computed locally on the holder's device.\n" +
  "Keep an unmodified copy of your original file or text in your offline vault to verify an exact hash match anytime.\n";

export function isHashOnlyText(canonicalText?: string | null): boolean {
  return Boolean(canonicalText && canonicalText.startsWith(HASH_ONLY_MARKER));
}

export function isValidSha256Hex(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(String(value ?? "").trim());
}

/**
 * Matches src/lib/canonicalize.ts exactly so client-side hashing produces
 * identical SHA-256 digests without importing server config.
 */
export function canonicalizeClientText(input: string): string {
  let s = input ?? "";
  s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  s = s
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n");
  if (!s.endsWith("\n")) s += "\n";
  return s;
}

export async function sha256HexFromBuffer(buf: ArrayBuffer | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "Local SHA-256 hashing requires a modern browser over HTTPS (Web Crypto API unavailable)."
    );
  }
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256HexFromText(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  return sha256HexFromBuffer(encoded);
}
