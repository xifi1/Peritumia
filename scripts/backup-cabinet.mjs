// Optional, host-side integration. No AWS credentials enter application containers.
// Deliberately uploads only the encrypted file produced by this backup invocation.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  createReadStream,
  lstatSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
process.umask(0o077);
const runner = fileURLToPath(new URL("./peritumia-server.sh", import.meta.url));
const instant = () => new Date().toISOString();
const day = 86400000;
function check(condition) {
  if (!condition)
    throw new Error("Preuve de sauvegarde hors site invalide ou incomplète.");
}
function number(value, maximum) {
  const n = Number(value);
  check(Number.isSafeInteger(n) && n > 0 && n <= maximum);
  return n;
}
export function config(env) {
  const bucket = env.PERITUMIA_BACKUP_BUCKET,
    owner = env.PERITUMIA_BACKUP_OWNER;
  const prefix = env.PERITUMIA_BACKUP_PREFIX;
  check(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? ""));
  check(/^\d{12}$/.test(owner ?? ""));
  check(/^[a-z0-9][a-z0-9-]{1,62}$/.test(prefix ?? ""));
  return {
    bucket,
    owner,
    prefix,
    maxHours: number(env.PERITUMIA_BACKUP_MAX_HOURS || 24, 8760),
    days: number(env.PERITUMIA_RETENTION_DAYS, 3650),
  };
}

async function digest(file) {
  const stat = lstatSync(file);
  check(
    stat.isFile() &&
      stat.nlink === 1 &&
      !(stat.mode & 0o077) &&
      stat.size <= 5 * 1024 ** 3 &&
      stat.size > 1900,
  );
  const hash = createHash("sha256");
  let time;
  for await (const block of createReadStream(file)) {
    if (time === undefined) {
      check(block.subarray(0, 8).toString() === "PTBACK01");
      time = Number(block.readBigUInt64BE(8));
    }
    hash.update(block);
  }
  return {
    bytes: stat.size,
    sha256: hash.digest("base64"),
    createdAt: new Date(time).toISOString(),
  };
}

function aws(args) {
  const output = execFileSync(
    "aws",
    ["s3api", ...args, "--output", "json", "--no-cli-pager"],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 1800000,
      env: {
        ...process.env,
        AWS_IGNORE_CONFIGURED_ENDPOINT_URLS: "true",
        AWS_CLI_AUTO_PROMPT: "off",
      },
    },
  );
  return JSON.parse(output);
}

function location(opts, key) {
  return [
    "--bucket",
    opts.bucket,
    "--expected-bucket-owner",
    opts.owner,
    "--key",
    key,
  ];
}
export function verify(opts, receipt, remote = aws) {
  const { key, version, bytes, sha256, createdAt, until } = receipt;
  check(receipt.bucket === opts.bucket && receipt.owner === opts.owner);
  check(
    typeof key === "string" &&
      key.startsWith(opts.prefix + "/") &&
      /^[0-9-]{10}\/[a-f0-9-]{36}\.ptbackup$/.test(
        key.slice(opts.prefix.length + 1),
      ),
  );
  check(
    typeof version === "string" &&
      /^[\w+./=-]{1,1024}$/.test(version) &&
      version !== "null",
  );
  check(
    Number.isSafeInteger(bytes) &&
      bytes > 1900 &&
      typeof sha256 === "string" &&
      /^[a-zA-Z0-9+/]{43}=$/.test(sha256),
  );
  const result = remote([
    "head-object",
    ...location(opts, key),
    "--version-id",
    version,
    "--checksum-mode",
    "ENABLED",
  ]);
  check(
    result.VersionId === version &&
      result.ContentLength === bytes &&
      result.ChecksumSHA256 === sha256,
  );
  const stamp = Date.parse(createdAt);
  const expiry = Date.parse(result.ObjectLockRetainUntilDate);
  check(
    result.Metadata?.created === createdAt &&
      result.ObjectLockMode === "COMPLIANCE" &&
      expiry >= Date.parse(until) &&
      expiry >= stamp + opts.days * day - 1000 &&
      expiry > Date.now(),
  );
  check(
    Date.parse(result.LastModified) >= stamp - 300000 &&
      Date.parse(result.LastModified) <= Date.now() + 300000,
  );
  return (
    stamp <= Date.now() + 300000 &&
    Date.now() - stamp <= opts.maxHours * 3600000
  );
}
export async function upload(opts, dir, remote = aws) {
  const file = join(dir, "data.ptbackup");
  const metadata = await digest(file);
  const age = Date.now() - Date.parse(metadata.createdAt);
  check(age >= -300000 && age <= opts.maxHours * 3600000);
  const key =
    opts.prefix +
    "/" +
    metadata.createdAt.slice(0, 10) +
    "/" +
    randomUUID() +
    ".ptbackup";
  const until = new Date(
    Math.ceil((Date.now() + opts.days * day) / 1000) * 1000,
  ).toISOString();
  const result = remote([
    "put-object",
    ...location(opts, key),
    "--body",
    file,
    "--if-none-match",
    "*",
    "--metadata",
    "created=" + metadata.createdAt,
    "--checksum-sha256",
    metadata.sha256,
    "--object-lock-mode",
    "COMPLIANCE",
    "--object-lock-retain-until-date",
    until,
  ]);
  const receipt = {
    ...metadata,
    owner: opts.owner,
    bucket: opts.bucket,
    key,
    version: result.VersionId,
    until,
  };
  check(
    result.ChecksumSHA256 === metadata.sha256 && verify(opts, receipt, remote),
  );
  writeFileSync(join(dir, "receipt.json"), JSON.stringify(receipt) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  return receipt;
}

function launch(args) {
  execFileSync(runner, args, { stdio: "inherit" });
}
async function run(command, dir, extra) {
  const opts = config(process.env);
  check(dir && dir.startsWith("/"));
  if (command === "save") {
    check(extra === "--confirm-retention");
    launch(["backup", dir]);
    await upload(opts, dir);
    console.log(
      "Copie chiffrée hors site vérifiée. Conservez le reçu dans le registre indépendant.",
    );
    return;
  }
  check(command === "check" || command === "drill");
  const receipt = JSON.parse(readFileSync(join(dir, "receipt.json"), "utf8"));
  const fresh = verify(opts, receipt);
  if (!fresh)
    console.error(
      "La copie est hors délai. Consultez le registre indépendant.",
    );
  if (command === "check") {
    check(fresh);
    return;
  }
  check(extra && extra.startsWith("/"));
  const pending = join(dir, "exercise-" + randomUUID());
  const { mkdirSync, rmSync } = await import("node:fs");
  mkdirSync(pending, { mode: 0o700 });
  try {
    const file = join(pending, "data.ptbackup");
    aws([
      "get-object",
      ...location(opts, receipt.key),
      "--version-id",
      receipt.version,
      "--checksum-mode",
      "ENABLED",
      file,
    ]);
    const d = await digest(file);
    check(
      d.sha256 === receipt.sha256 &&
        d.bytes === receipt.bytes &&
        d.createdAt === receipt.createdAt,
    );
    launch(["drill", pending, extra]);
    check(fresh);
  } finally {
    rmSync(pending, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [command, dir, extra] = process.argv.slice(2);
  const started = Date.now();
  try {
    await run(command, dir, extra);
  } catch {
    console.error(
      "Sauvegarde hors site non validée. Vérifiez le registre, le compte, les droits, la rétention et le délai. Consultez docs/security/exploitation.md.",
    );
    process.exitCode = 1;
  }
  const event = JSON.stringify({
    at: instant(),
    service: "offsite",
    operation: ["save", "check", "drill"].includes(command)
      ? command
      : "invalid",
    outcome: process.exitCode ? "failure" : "success",
    durationMs: Date.now() - started,
  });
  console.error(event);
  try {
    execFileSync("logger", ["-t", "peritumia-maintenance", event]);
  } catch {
    console.error("Vérifiez la collecte du journal système.");
  }
}
