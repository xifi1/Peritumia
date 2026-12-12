import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { Readable, Writable } from "node:stream";
import {
  decryptArchive,
  encryptArchive,
  generateRecovery,
  openKey,
  sealKey,
  validateRecipient,
  validateRecovery,
  type Recovery,
} from "../server/hybrid.mjs";

const purpose = "peritumia.sqlite/installation-test-a";
function flip(buffer: Buffer, offset: number) {
  const copy = Buffer.from(buffer);
  copy[offset] ^= 1;
  return copy;
}
function changed(text: string) {
  return flip(Buffer.from(text, "base64"), 0).toString("base64");
}

test("Le kit se recharge après sérialisation et le destinataire reste public", async () => {
  const { recipient, recovery, authKey } = await generateRecovery();
  assert.equal(recipient.suite, "MLKEM1024-P384/HKDF-SHA384/AES-256-GCM");
  assert.equal(recipient.version, 1);
  assert.equal(
    recipient.id,
    createHash("sha384")
      .update(Buffer.from(recipient.publicKey, "base64"))
      .digest("hex"),
  );
  assert.equal(authKey.length, 32);
  assert.equal(authKey.toString("base64"), recovery.authKey);
  assert.notEqual(recovery.privateKey, recovery.authKey);
  assert.deepEqual(Object.keys(recipient).sort(), [
    "id",
    "publicKey",
    "suite",
    "version",
  ]);
  const parsed = JSON.parse(JSON.stringify(recovery));
  await validateRecipient(parsed.recipient);
  await validateRecovery(parsed);
  const key = randomBytes(32);
  const sealed = await sealKey(key, recipient, purpose);
  assert.deepEqual(
    await openKey(JSON.parse(JSON.stringify(sealed)), parsed, purpose),
    key,
  );
  const next = await sealKey(key, recipient, purpose);
  assert.notEqual(next.encapsulation, sealed.encapsulation);
  assert.notEqual(next.ciphertext, sealed.ciphertext);
});

test("Une clé ne change ni d’installation ni de destinataire sans réencapsulation", async () => {
  const before = await generateRecovery(),
    after = await generateRecovery();
  const key = randomBytes(32);
  const first = await sealKey(key, before.recipient, purpose);
  await assert.rejects(openKey(first, before.recovery, purpose + "-autre"));
  await assert.rejects(openKey(first, after.recovery, purpose));
  await assert.rejects(
    openKey(
      { ...first, recipientId: after.recipient.id },
      after.recovery,
      purpose,
    ),
  );
  const unsealed = await openKey(first, before.recovery, purpose);
  const rotated = await sealKey(unsealed, after.recipient, purpose);
  unsealed.fill(0);
  await assert.rejects(openKey(rotated, before.recovery, purpose));
  assert.deepEqual(await openKey(rotated, after.recovery, purpose), key);
});

test("Les formats ambigus et les enveloppes dégradées sont refusés", async () => {
  const { recipient, recovery } = await generateRecovery();
  const key = randomBytes(32);
  const envelope = await sealKey(key, recipient, purpose);
  for (const bad of [
    null,
    [],
    recovery,
    { ...recipient, extra: true },
    { ...recipient, version: 2 },
    { ...recipient, suite: "P-384" },
    { ...recipient, id: "0".repeat(96) },
    { ...recipient, publicKey: changed(recipient.publicKey) },
    { ...recipient, publicKey: recipient.publicKey + "\n" },
  ]) {
    await assert.rejects(validateRecipient(bad));
  }
  await assert.rejects(
    validateRecovery({ ...recovery, privateKey: changed(recovery.privateKey) }),
  );
  await assert.rejects(validateRecovery({ ...recovery, authKey: "" }));
  await assert.rejects(sealKey(Buffer.alloc(31), recipient, purpose));
  await assert.rejects(sealKey(key, recipient, ""));
  for (const modification of [
    { version: 2 },
    { suite: "ML-KEM-1024" },
    { encapsulation: changed(envelope.encapsulation) },
    { ciphertext: changed(envelope.ciphertext) },
    { ciphertext: envelope.ciphertext + "!" },
    { extra: "untrusted" },
  ]) {
    await assert.rejects(
      openKey(Object.assign({}, envelope, modification), recovery, purpose),
    );
  }
});

function collector() {
  const parts: Buffer[] = [];
  const output = new Writable({
    write(buf, _encoding, done) {
      parts.push(Buffer.from(buf));
      done();
    },
  });
  return { output, contents: () => Buffer.concat(parts) };
}

async function restore(input: Readable, recovery: Recovery) {
  const { output, contents } = collector();
  const metadata = await decryptArchive(input, output, recovery);
  assert.ok(output.writableFinished);
  return { plaintext: contents(), metadata };
}

async function archive(
  data: Buffer,
  { recipient, authKey }: Awaited<ReturnType<typeof generateRecovery>>,
) {
  const { output, contents } = collector();
  const metadata = await encryptArchive(
    Readable.from([data]),
    output,
    recipient,
    authKey,
  );
  assert.ok(output.writableFinished);
  return { file: contents(), metadata };
}

test("Les archives se relisent même si l’en-tête et la fin arrivent octet par octet", async () => {
  const kit = await generateRecovery();
  const data = Buffer.from(
    "CONFIDENTIEL-TEST-" + randomBytes(32).toString("hex"),
  );
  const { file, metadata } = await archive(data, kit);
  assert.equal(file.subarray(0, 8).toString(), "PTBACK01");
  assert.ok(!file.includes(data));
  assert.ok(!file.includes(kit.authKey));
  assert.ok(!file.includes(Buffer.from(kit.recovery.privateKey, "base64")));
  assert.equal(metadata.recipientId, kit.recipient.id);
  assert.equal(metadata.bytes, data.length);
  assert.equal(new Date(metadata.createdAt).toISOString(), metadata.createdAt);
  const { file: second } = await archive(data, kit);
  assert.notDeepEqual(file, second);
  const pieces = Array.from(file, (byte) => Buffer.from([byte]));
  const recovered = await restore(Readable.from(pieces), kit.recovery);
  assert.deepEqual(recovered.metadata, metadata);
  assert.deepEqual(recovered.plaintext, data);
});

test("Le flux binaire supporte plusieurs mégaoctets et une écriture asynchrone", async () => {
  const kit = await generateRecovery();
  const chunks = Array.from({ length: 31 }, () => randomBytes(116123));
  const sink = collector();
  const metadata = await encryptArchive(
    Readable.from(chunks),
    sink.output,
    kit.recipient,
    kit.authKey,
  );
  const expected = createHash("sha384")
    .update(Buffer.concat(chunks))
    .digest("hex");
  const received = createHash("sha384");
  const output = new Writable({
    highWaterMark: 1024,
    write(buf, _enc, cb) {
      received.update(buf);
      setImmediate(cb);
    },
  });
  const file = sink.contents();
  function* split() {
    for (let i = 0; i < file.length; i += 8777)
      yield file.subarray(i, i + 8777);
  }
  assert.deepEqual(
    await decryptArchive(Readable.from(split()), output, kit.recovery),
    metadata,
  );
  assert.equal(received.digest("hex"), expected);
});

test("L’archive refuse les altérations, troncatures, ajouts et substitutions", async () => {
  const kit = await generateRecovery();
  const data = randomBytes(512);
  const { file } = await archive(data, kit);
  const open = (bytes: Buffer) => restore(Readable.from([bytes]), kit.recovery);
  for (const offset of [
    0,
    9,
    16,
    65,
    123,
    file.length - 65,
    file.length - 64,
    file.length - 1,
  ]) {
    await assert.rejects(open(flip(file, offset)));
  }
  for (const length of [0, 7, 128, file.length - 65, file.length - 1])
    await assert.rejects(open(file.subarray(0, length)));
  await assert.rejects(open(Buffer.concat([file, Buffer.alloc(1)])));
  await assert.rejects(open(Buffer.concat([file, file])));
  const other = await generateRecovery();
  await assert.rejects(restore(Readable.from([file]), other.recovery));
  // An attacker knowing only the recipient can create a valid HPKE message
  // and a valid GCM tag, but not the installation's authentication code.
  const forgery = await archive(data, { ...kit, authKey: other.authKey });
  await assert.rejects(open(forgery.file), /Origine/);
  // Even with the MAC recomputed after tampering, GCM must still reject.
  const altered = flip(file, file.length - 65);
  const mac = createHmac("sha384", kit.authKey)
    .update(altered.subarray(0, -48))
    .digest();
  mac.copy(altered, altered.length - 48);
  await assert.rejects(open(altered));
});

test("Un flux vide, interrompu ou impossible à écrire ne valide jamais une sauvegarde", async () => {
  const kit = await generateRecovery();
  await assert.rejects(archive(Buffer.alloc(0), kit));
  await assert.rejects(
    archive(randomBytes(128), { ...kit, authKey: Buffer.alloc(0) }),
  );
  function* interrupted() {
    yield randomBytes(7);
    throw new Error("flux interrompu");
  }
  await assert.rejects(
    encryptArchive(
      Readable.from(interrupted()),
      collector().output,
      kit.recipient,
      kit.authKey,
    ),
    /flux interrompu/,
  );
  const sink = new Writable({
    write(_chunk, _enc, done) {
      done(new Error("espace insuffisant"));
    },
  });
  const { file } = await archive(randomBytes(4096), kit);
  await assert.rejects(
    decryptArchive(Readable.from([file]), sink, kit.recovery),
    /espace insuffisant/,
  );
});
