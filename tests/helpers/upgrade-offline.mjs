// Preload only in the isolated API, its document parser and the maintenance CLI.
import childProcess from "node:child_process";
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const audit = process.env.QUALIFICATION_NETWORK_AUDIT;
function deny() {
  appendFileSync(audit, "outbound-attempt\n", { mode: 0o600 });
  throw new Error("Réseau sortant interdit pendant la qualification.");
}
globalThis.fetch = deny;
// tsx probes a Unix IPC socket owned by the parent under our private TMPDIR.
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  const path = typeof options === "string" ? options : options?.path;
  if (
    path === join(tmpdir(), "tsx-" + process.geteuid(), process.ppid + ".pipe")
  )
    return connect.apply(this, args);
  return deny();
};

// The parser starts with a reduced environment and its own execArgv.
const fork = childProcess.fork;
childProcess.fork = (module, args, options = {}) =>
  fork(module, args, {
    ...options,
    env: { ...options.env, QUALIFICATION_NETWORK_AUDIT: audit },
    execArgv: [
      "--import",
      import.meta.url,
      ...(options.execArgv ?? process.execArgv),
    ],
  });
syncBuiltinESMExports();
