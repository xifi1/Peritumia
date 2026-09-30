// Used only by the isolated qualification server. Any outbound attempt fails the test.
import { appendFileSync } from "node:fs";
globalThis.fetch = async () => {
  appendFileSync(
    process.env.QUALIFICATION_NETWORK_AUDIT,
    "outbound-attempt\n",
    { mode: 0o600 },
  );
  throw new Error("Qualification sans IA : réseau sortant interdit.");
};
