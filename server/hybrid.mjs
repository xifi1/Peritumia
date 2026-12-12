import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { pipeline } from "node:stream/promises";
import {
  AEAD_AES_256_GCM,
  CipherSuite,
  KDF_HKDF_SHA384,
  KEM_MLKEM1024_P384,
} from "hpke";

// A version fixes both the HPKE suite and its wire format. Never fall back to
// another KEM when the native crypto provider cannot handle this one.
const version = 1;
const suite = "MLKEM1024-P384/HKDF-SHA384/AES-256-GCM";
const hpke = new CipherSuite(
  KEM_MLKEM1024_P384,
  KDF_HKDF_SHA384,
  AEAD_AES_256_GCM,
);
const KEY = 32;
const TAG = 16;
const DIGEST = 48;
const ENC = 1665;
const WRAPPED = KEY + TAG;

function requireValid(condition) {
  if (!condition)
    throw new Error("Clé ou format de chiffrement Peritumia invalide.");
}

function checkRecord(value, fields) {
  requireValid(
    value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === fields.length + 2 &&
      fields.every((field) => Object.hasOwn(value, field)) &&
      Object.hasOwn(value, "version") &&
      value.version === version &&
      Object.hasOwn(value, "suite") &&
      value.suite === suite,
  );
}

function decode(text, size) {
  // Buffer.from accepts malformed base64 and ignores trailing garbage.
  requireValid(
    typeof text === "string" && text.length === 4 * Math.ceil(size / 3),
  );
  const data = Buffer.from(text, "base64");
  requireValid(data.length === size && data.toString("base64") === text);
  return data;
}

function fingerprint(bytes) {
  return createHash("sha384").update(bytes).digest("hex");
}

async function publicKey(recipient) {
  checkRecord(recipient, ["id", "publicKey"]);
  const bytes = decode(recipient.publicKey, ENC);
  requireValid(recipient.id === fingerprint(bytes));
  const imported = await hpke.DeserializePublicKey(bytes);
  requireValid(bytes.equals(await hpke.SerializePublicKey(imported)));
  return imported;
}

export async function validateRecipient(recipient) {
  await publicKey(recipient);
}

export async function generateRecovery() {
  const pair = await hpke.GenerateKeyPair(true);
  const publicBytes = Buffer.from(
    await hpke.SerializePublicKey(pair.publicKey),
  );
  const recipient = {
    version,
    suite,
    id: fingerprint(publicBytes),
    publicKey: publicBytes.toString("base64"),
  };
  const secret = await hpke.SerializePrivateKey(pair.privateKey);
  try {
    // Independent secret shared by the installation and its offline recovery
    // kit. Knowledge of the public HPKE key alone must not permit forgery.
    const authKey = randomBytes(KEY);
    const recovery = {
      version,
      suite,
      recipient: { ...recipient },
      privateKey: Buffer.from(
        secret.buffer,
        secret.byteOffset,
        secret.byteLength,
      ).toString("base64"),
      authKey: authKey.toString("base64"),
    };
    return { recipient, recovery, authKey };
  } finally {
    secret.fill(0);
  }
}

function context(scope, id, purpose) {
  requireValid(
    typeof purpose === "string" && purpose.length > 0 && purpose.length <= 4096,
  );
  return {
    info: Buffer.from(JSON.stringify(["peritumia", version, suite, scope])),
    aad: Buffer.from(JSON.stringify([id, purpose])),
  };
}

async function wrap(key, recipient, scope, purpose) {
  requireValid(Buffer.isBuffer(key) && key.length === KEY);
  const options = context(scope, recipient?.id, purpose);
  const pk = await publicKey(recipient);
  const { encapsulatedSecret, ciphertext } = await hpke.Seal(pk, key, options);
  requireValid(
    encapsulatedSecret.length === ENC && ciphertext.length === WRAPPED,
  );
  return { enc: Buffer.from(encapsulatedSecret), ct: Buffer.from(ciphertext) };
}

async function unwrap(enc, ct, id, recovery, scope, purpose) {
  checkRecord(recovery, ["recipient", "privateKey", "authKey"]);
  await validateRecipient(recovery.recipient);
  requireValid(recovery.recipient.id === id);
  const options = context(scope, id, purpose);
  const seed = decode(recovery.privateKey, KEY);
  try {
    const sk = await hpke.DeserializePrivateKey(seed);
    const key = await hpke.Open(sk, enc, ct, options);
    requireValid(key.length === KEY);
    return Buffer.from(key.buffer, key.byteOffset, key.byteLength);
  } catch {
    throw new Error(
      "Impossible de déchiffrer la clé. Vérifiez le kit de récupération et l’intégrité des données.",
    );
  } finally {
    seed.fill(0);
  }
}

export async function sealKey(key, recipient, purpose) {
  const { enc, ct } = await wrap(key, recipient, "database", purpose);
  return {
    version,
    suite,
    recipientId: recipient.id,
    encapsulation: enc.toString("base64"),
    ciphertext: ct.toString("base64"),
  };
}

export async function openKey(envelope, recovery, purpose) {
  checkRecord(envelope, ["recipientId", "encapsulation", "ciphertext"]);
  return unwrap(
    decode(envelope.encapsulation, ENC),
    decode(envelope.ciphertext, WRAPPED),
    envelope.recipientId,
    recovery,
    "database",
    purpose,
  );
}

// Check the public/private pair even before a first backup exists.
export async function validateRecovery(recovery) {
  checkRecord(recovery, ["recipient", "privateKey", "authKey"]);
  decode(recovery.authKey, KEY).fill(0);
  const challenge = randomBytes(KEY);
  let opened;
  try {
    const test = await sealKey(challenge, recovery.recipient, "recovery-check");
    opened = await openKey(test, recovery, "recovery-check");
    requireValid(timingSafeEqual(challenge, opened));
  } finally {
    opened?.fill(0);
    challenge.fill(0);
  }
}

// Archive v1 (binary, no padding). The prefix is bound into HPKE, the entire
// header into GCM, and *all* bytes up to and including the GCM tag into HMAC.
// PTBACK01 | epoch ms BE64 | recipient SHA384 | IV | enc | wrapped key |
// ciphertext | GCM tag | HMAC-SHA384. A fresh key is used exactly once.
const MAGIC = Buffer.from("PTBACK01");
const IV = 12;
const ID_START = MAGIC.length + 8;
const PREFIX = ID_START + DIGEST + IV;
const HEADER = PREFIX + ENC + WRAPPED;
const TRAILER = TAG + DIGEST;
// SP 800-38D §5.2.1.1 limits a single GCM invocation to 2^39 − 256 bits.
const LIMIT = 2 ** 36 - 32;

function checkSize(bytes) {
  if (bytes > LIMIT)
    throw new Error("Sauvegarde trop volumineuse pour le format chiffré v1.");
}

function metadata(header, bytes) {
  requireValid(bytes > 0);
  return {
    createdAt: new Date(
      Number(header.readBigUInt64BE(MAGIC.length)),
    ).toISOString(),
    recipientId: header.subarray(ID_START, PREFIX - IV).toString("hex"),
    bytes,
  };
}

export async function encryptArchive(input, output, recipient, authKey) {
  let result;
  await pipeline(
    input,
    async function* (source) {
      requireValid(Buffer.isBuffer(authKey) && authKey.length === KEY);
      const mac = createHmac("sha384", authKey);
      const key = randomBytes(KEY);
      try {
        const iv = randomBytes(IV);
        const date = Buffer.alloc(8);
        date.writeBigUInt64BE(BigInt(Date.now()));
        requireValid(
          typeof recipient?.id === "string" &&
            /^[0-9a-f]{96}$/.test(recipient.id),
        );
        const prefix = Buffer.concat([
          MAGIC,
          date,
          Buffer.from(recipient.id, "hex"),
          iv,
        ]);
        const { enc, ct } = await wrap(
          key,
          recipient,
          "archive",
          prefix.toString("base64"),
        );
        const header = Buffer.concat([prefix, enc, ct]);
        const cipher = createCipheriv("aes-256-gcm", key, iv, {
          authTagLength: TAG,
        });
        cipher.setAAD(header);
        mac.update(header);
        yield header;
        let bytes = 0;
        for await (const chunk of source) {
          requireValid(chunk instanceof Uint8Array);
          bytes += chunk.length;
          checkSize(bytes);
          const encrypted = cipher.update(chunk);
          mac.update(encrypted);
          yield encrypted;
        }
        result = metadata(header, bytes);
        const end = Buffer.concat([cipher.final(), cipher.getAuthTag()]);
        mac.update(end);
        yield Buffer.concat([end, mac.digest()]);
      } finally {
        key.fill(0);
      }
    },
    output,
  );
  return result;
}

// Only write to a private, disposable file. Never extract or publish any
// output before the Promise resolves. Discard the whole output on rejection.
export async function decryptArchive(input, output, recovery) {
  let result;
  await pipeline(
    input,
    async function* (source) {
      checkRecord(recovery, ["recipient", "privateKey", "authKey"]);
      const authKey = decode(recovery.authKey, KEY);
      const mac = createHmac("sha384", authKey);
      authKey.fill(0);
      const header = Buffer.alloc(HEADER);
      let filled = 0,
        bytes = 0,
        pending = Buffer.alloc(0);
      let decipher;
      for await (const chunk of source) {
        requireValid(chunk instanceof Uint8Array);
        let data = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
        if (filled < HEADER) {
          const consumed = data.copy(header, filled);
          filled += consumed;
          if (filled < HEADER) continue;
          requireValid(header.subarray(0, MAGIC.length).equals(MAGIC));
          const key = await unwrap(
            header.subarray(PREFIX, PREFIX + ENC),
            header.subarray(PREFIX + ENC),
            header.subarray(ID_START, PREFIX - IV).toString("hex"),
            recovery,
            "archive",
            header.subarray(0, PREFIX).toString("base64"),
          );
          try {
            decipher = createDecipheriv(
              "aes-256-gcm",
              key,
              header.subarray(PREFIX - IV, PREFIX),
              { authTagLength: TAG },
            );
          } finally {
            key.fill(0);
          }
          decipher.setAAD(header);
          mac.update(header);
          data = data.subarray(consumed);
        }
        // Only retain the last 64 bytes across reads, even if the tag or MAC
        // spans multiple chunks. The stream never buffers the whole archive.
        const next = Buffer.concat([pending, data]);
        const size = Math.max(0, next.length - TRAILER);
        pending = Buffer.from(next.subarray(size));
        if (size) {
          bytes += size;
          checkSize(bytes);
          const body = next.subarray(0, size);
          mac.update(body);
          yield decipher.update(body);
        }
      }
      requireValid(decipher && pending.length === TRAILER && bytes > 0);
      const tag = pending.subarray(0, TAG);
      mac.update(tag);
      if (!timingSafeEqual(mac.digest(), pending.subarray(TAG)))
        throw new Error("Origine ou intégrité de la sauvegarde invalide.");
      decipher.setAuthTag(tag);
      yield decipher.final();
      result = metadata(header, bytes);
    },
    output,
  );
  return result;
}
