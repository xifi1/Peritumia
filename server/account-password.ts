import { PublicError } from "./public-error";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { dictionary } from "@zxcvbn-ts/language-common";
import { z } from "zod";

// Exact whole-password comparisons, never send a hash prefix or login to a provider.
const common = new Set(dictionary["passwords-common"]);
export const newPassword = z
  .string()
  .max(128)
  .refine(
    (value) => Array.from(value).length >= 15,
    "Utilisez au moins 15 caractères.",
  )
  .refine((value) => {
    const lower = value.normalize("NFKC").trim().toLowerCase();
    return (
      lower.length > 0 &&
      !common.has(lower) &&
      !/^(.{1,8})\1+$/u.test(lower) &&
      !/^(?:peritumia|mot.?de.?passe|password|azerty|qwerty|administrateur|bienvenue|changeme)[\d\p{P}\p{S}\s]*$/u.test(
        lower,
      ) &&
      !"0123456789".repeat(14).includes(lower)
    );
  }, "Ce mot de passe est courant ou prévisible. Choisissez une phrase unique.");

// OWASP scrypt profile with ~32 MiB per concurrent operation.
// Parameters are fixed by the version, never interpreted from user-controlled numbers.
const prefix = "scrypt-v2:32768:8:3:";
let active = 0;
const waiting: Array<() => void> = [];
async function derive(value: string, salt: string, legacy = false) {
  if (active < 2) active++;
  else {
    if (waiting.length >= 16)
      throw new PublicError(
        "Trop de connexions simultanées. Réessayez dans quelques instants.",
        429,
      );
    await new Promise<void>((ready) => waiting.push(ready));
  }
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        value,
        salt,
        64,
        { N: 32768, r: 8, p: legacy ? 1 : 3, maxmem: 64 * 1024 * 1024 },
        (err, key) => (err ? reject(err) : resolve(key)),
      ),
    );
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}
export async function passwordHash(value: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await derive(value, salt);
  try {
    return prefix + salt + ":" + derived.toString("hex");
  } finally {
    derived.fill(0);
  }
}
export function legacyPassword(stored: string) {
  return /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored);
}
export async function verifyPassword(value: string, stored?: string) {
  const legacy = !!stored && legacyPassword(stored);
  const fields = legacy
    ? stored
    : stored?.startsWith(prefix)
      ? stored.slice(prefix.length)
      : "";
  const valid = !!fields && legacyPassword(fields);
  const [salt, expected] = valid
    ? fields.split(":")
    : ["0".repeat(32), "0".repeat(128)];
  const actual = await derive(value, salt, legacy);
  try {
    return timingSafeEqual(actual, Buffer.from(expected, "hex")) && valid;
  } finally {
    actual.fill(0);
  }
}
