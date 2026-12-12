// Test-only virtual key for the isolated SMTP test. No test mode in application code.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";
const hash = (v: string | Buffer) => createHash("sha256").update(v).digest();
export function fictitiousKey() {
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = pair.publicKey.export({ format: "jwk" });
  const cose = isoCBOR.encode(
    new Map<number, number | Buffer>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x!, "base64url")],
      [-3, Buffer.from(jwk.y!, "base64url")],
    ]),
  );
  const raw = randomBytes(32);
  const id = raw.toString("base64url");
  let counter = 0;
  let userHandle = "";
  return (
    { ticket, mode, options }: { ticket: string; mode: string; options: any },
    verified = true,
  ) => {
    const create = mode === "create";
    const client = Buffer.from(
      JSON.stringify({
        type: create ? "webauthn.create" : "webauthn.get",
        challenge: options.challenge,
        origin: "https://app.cabinet.test",
        crossOrigin: false,
      }),
    );
    const head = Buffer.alloc(5);
    head[0] = 1 + (verified ? 4 : 0) + (create ? 64 : 0);
    head.writeUInt32BE(++counter, 1);
    const data = Buffer.concat([hash("app.cabinet.test"), head]);
    const response: Record<string, string> = {
      clientDataJSON: client.toString("base64url"),
    };
    if (create) {
      userHandle = options.user.id;
      const authData = Buffer.concat([
        data,
        Buffer.alloc(16),
        Buffer.from([0, raw.length]),
        raw,
        cose,
      ]);
      response.attestationObject = Buffer.from(
        isoCBOR.encode(
          new Map<string, string | Buffer | Map<never, never>>([
            ["fmt", "none"],
            ["attStmt", new Map<never, never>()],
            ["authData", authData],
          ]),
        ),
      ).toString("base64url");
    } else {
      response.authenticatorData = data.toString("base64url");
      response.signature = sign(
        "sha256",
        Buffer.concat([data, hash(client)]),
        pair.privateKey,
      ).toString("base64url");
      response.userHandle = userHandle;
    }
    return {
      ticket,
      response: {
        id,
        rawId: id,
        response,
        type: "public-key",
        clientExtensionResults: {},
      },
    };
  };
}
