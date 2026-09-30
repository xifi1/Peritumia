// Test-only preload: pause a completed KDF/conversion to exercise authorization races.
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Packer } from "docx";
function pause(kind: string, done: () => void) {
  const root = process.env.DATA_DIR!,
    hold = join(root, `hold-${kind}`),
    release = join(root, `release-${kind}`);
  if (!existsSync(hold)) {
    done();
    return;
  }
  unlinkSync(hold);
  writeFileSync(join(root, `paused-${kind}`), "ready");
  const timer = setInterval(() => {
    if (existsSync(release)) {
      clearInterval(timer);
      unlinkSync(release);
      done();
    }
  }, 5);
  timer.unref();
}
const scrypt = crypto.scrypt;
(crypto as any).scrypt = (...args: any[]) => {
  const callback = args.pop();
  return (scrypt as any)(...args, (...result: any[]) =>
    pause("kdf", () => callback(...result)),
  );
};
syncBuiltinESMExports();
const toBuffer = Packer.toBuffer;
Packer.toBuffer = async (...args: Parameters<typeof toBuffer>) => {
  const buffer = await toBuffer.apply(Packer, args);
  await new Promise<void>((resolve) => pause("docx", resolve));
  return buffer;
};
