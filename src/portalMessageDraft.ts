type Message = { message: string; target: string; nonce: string };
const encode = (text: string) => new TextEncoder().encode(text);
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

export async function portalDraftKey(
  token: string,
  scope: "message" | "questionnaire",
) {
  const secret = await crypto.subtle.importKey(
    "raw",
    encode(token),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encode("Peritumia"),
      info: encode("portal-" + scope + "-v1"),
    },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// The portal has no individual accounts. Only the current tab retains the
// ciphertext, and reopening it requires the complete random 256-bit link
// secret (fragment and code), after the server authorizes the publication.
export async function portalMessageDraft(token: string) {
  const slot =
    "pt.portal." +
    base64(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", encode("portal-slot:" + token)),
      ),
    );
  const key = await portalDraftKey(token, "message");
  let generation = 0;
  function clear() {
    generation++;
    sessionStorage.removeItem(slot);
  }
  async function read() {
    const stored = sessionStorage.getItem(slot);
    if (!stored) return;
    const bytes = Uint8Array.from(atob(stored), (c) => c.charCodeAt(0));
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    const saved: Message & { expires: number } = JSON.parse(
      new TextDecoder().decode(plain),
    );
    if (Date.now() < saved.expires) return saved;
    clear();
  }
  async function save(values: Message, expiresAt: string) {
    const version = ++generation;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const expires = Math.min(Date.parse(expiresAt), Date.now() + 600_000);
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encode(JSON.stringify({ ...values, expires })),
    );
    if (version !== generation) return false;
    sessionStorage.setItem(
      slot,
      base64(new Uint8Array([...iv, ...new Uint8Array(encrypted)])),
    );
    return true;
  }
  return { read, save, clear };
}
