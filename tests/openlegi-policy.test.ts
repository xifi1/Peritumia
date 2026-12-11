import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchOpenlegi,
  openlegiNetworkAddress,
} from "../server/openlegi-endpoints";
import { callLegiTool } from "../server/legi-api";
import { createPersonalOpenlegi } from "../server/mcp";
import {
  approvedOpenlegiTools,
  checkedOpenlegiArguments,
} from "../server/openlegi-tools";
import { createServer } from "node:https";
import { execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { mockOpenlegi } from "./helpers/mock-openlegi";
import { join } from "node:path";
import { tmpdir } from "node:os";

const origin = "https://legal.example.test";
const policy = {
  DEPLOYMENT_MODE: "server",
  OPENLEGI_ALLOWED_ENDPOINTS: origin + "=192.0.2.1",
};

test("Politique de destination Openlegi avant toute connexion", async (t) => {
  assert.equal(
    openlegiNetworkAddress(new URL(origin + "/mcp?test=1"), policy),
    "192.0.2.1",
  );
  assert.throws(
    () => openlegiNetworkAddress(new URL("http://localhost:3000/mcp"), policy),
    /non autorisée|pas autorisée/,
  );
  assert.throws(
    () =>
      openlegiNetworkAddress(new URL(origin + "/mcp"), {
        DEPLOYMENT_MODE: "server",
      }),
    /pas autorisée/,
  );
  assert.throws(() =>
    openlegiNetworkAddress(new URL(origin + ":10443/mcp"), policy),
  );
  assert.equal(
    openlegiNetworkAddress(new URL(origin), { DEPLOYMENT_MODE: "local" }),
    undefined,
  );
  const oldMode = process.env.DEPLOYMENT_MODE,
    oldRule = process.env.OPENLEGI_ALLOWED_ENDPOINTS;
  process.env.DEPLOYMENT_MODE = "server";
  process.env.OPENLEGI_ALLOWED_ENDPOINTS = policy.OPENLEGI_ALLOWED_ENDPOINTS;
  const network = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Aucun transport attendu");
  });
  const blocked = createPersonalOpenlegi();
  try {
    await assert.rejects(
      blocked.configure({ url: "https://other.example.test/mcp" }),
      /pas autorisée/,
    );
    await assert.rejects(
      fetchOpenlegi("https://other.example.test/mcp"),
      /pas autorisée/,
    );
    assert.equal(network.mock.callCount(), 0);
  } finally {
    await blocked.dispose();
    if (oldMode === undefined) delete process.env.DEPLOYMENT_MODE;
    else process.env.DEPLOYMENT_MODE = oldMode;
    if (oldRule === undefined) delete process.env.OPENLEGI_ALLOWED_ENDPOINTS;
    else process.env.OPENLEGI_ALLOWED_ENDPOINTS = oldRule;
  }
});

test("Une connexion enregistrée localement reste bloquée après reprise sur un serveur, même pour l’admin de son espace personnel", async () => {
  const mock = await mockOpenlegi();
  const dir = mkdtempSync(join(tmpdir(), "peritumia-mcp-persisted-"));
  const invoke = async (operation: string, env: NodeJS.ProcessEnv) => {
    const script = `
      import assert from "node:assert/strict";
      import {runWithAccess} from "./server/access.ts";
      import {configureOpenlegi, workspaceOpenlegi, openlegiStatus} from "./server/credentials.ts";
      await runWithAccess({workspaceId:"personal", userId:"member", role:"admin", sessionId:"test", validate:()=>true}, async () => { ${operation} });
    `;
    return promisify(execFile)(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", script],
      { env: { ...process.env, DATA_DIR: dir, ...env } },
    );
  };
  try {
    mock.labels.set("fixture", "MCP simulé");
    await invoke(
      'await configureOpenlegi({url:process.env.FIXTURE_URL,token:"fixture"})',
      {
        DEPLOYMENT_MODE: "local",
        OPENLEGI_ALLOWED_ENDPOINTS: "",
        FIXTURE_URL: mock.url,
      },
    );
    const previous = mock.requests.length;
    await invoke(
      "assert.equal(openlegiStatus().configured,true); await assert.rejects(workspaceOpenlegi(), /pas autorisée/);",
      { DEPLOYMENT_MODE: "server", OPENLEGI_ALLOWED_ENDPOINTS: "" },
    );
    assert.equal(mock.requests.length, previous);
  } finally {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Catalogue MCP local et arguments limités aux recherches approuvées", () => {
  assert.throws(
    () =>
      callLegiTool("rechercher_legi_local", { query: "preuve", autre: 123 }),
    /Unrecognized key/,
  );
  assert.throws(
    () =>
      callLegiTool("lire_article_legi_local", {
        id: "LEGIARTI000000000001",
        autre: 123,
      }),
    /Unrecognized key/,
  );
  const announced = [
    "rechercher_code",
    "rechercher_option_test",
    "lister_codes_juridiques",
  ].map((name) => ({
    name,
    description: "Description distante",
    inputSchema: { type: "object" as const },
  }));
  const tools = approvedOpenlegiTools(announced);
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["rechercher_code", "lister_codes_juridiques"],
  );
  assert.ok(!JSON.stringify(tools).includes("Description distante"));
  assert.deepEqual(
    checkedOpenlegiArguments("rechercher_code", {
      search: "preuve",
      page_size: 5,
    }),
    { search: "preuve", page_size: 5 },
  );
  assert.throws(
    () => checkedOpenlegiArguments("rechercher_option_test", {}),
    /non autorisé/,
  );
  assert.throws(
    () =>
      checkedOpenlegiArguments("rechercher_code", {
        search: "preuve",
        autre: "valeur",
      }),
    /invalides/,
  );
  assert.throws(
    () =>
      checkedOpenlegiArguments("rechercher_code", {
        search: "preuve",
        page_size: 1000,
      }),
    /invalides/,
  );
  assert.throws(
    () =>
      checkedOpenlegiArguments("lister_codes_juridiques", { search: "preuve" }),
    /invalides/,
  );
});

test("Transport MCP HTTPS : IP fixée par l’exploitant et identité TLS de l’origine", async () => {
  const dir = mkdtempSync(join(tmpdir(), "peritumia-mcp-policy-"));
  const key = join(dir, "test.key"),
    cert = join(dir, "test.pem");
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        key,
        "-out",
        cert,
        "-days",
        "1",
        "-subj",
        "/CN=recherche.example.test",
        "-addext",
        "subjectAltName=DNS:recherche.example.test",
      ],
      { stdio: "ignore" },
    );
    const seen: string[] = [];
    const server = createServer(
      { key: readFileSync(key), cert: readFileSync(cert) },
      (req, res) => {
        seen.push(req.headers.host || "");
        res.end("catalogue fictif");
      },
    );
    try {
      await new Promise<void>((resolve, reject) =>
        server.once("error", reject).listen(0, "127.0.0.1", resolve),
      );
      const port = (server.address() as { port: number }).port;
      const origin = "https://recherche.example.test:" + port;
      const script =
        'import {fetchOpenlegi} from "./server/openlegi-endpoints.ts"; console.log(await (await fetchOpenlegi(process.env.FIXTURE_ORIGIN + "/mcp")).text());';
      const env = {
        ...process.env,
        NODE_EXTRA_CA_CERTS: cert,
        DEPLOYMENT_MODE: "server",
        OPENLEGI_ALLOWED_ENDPOINTS: origin + "=127.0.0.1",
        FIXTURE_ORIGIN: origin,
      };
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ["--import", "tsx", "--input-type=module", "-e", script],
        { env },
      );
      assert.equal(stdout.trim(), "catalogue fictif");
      const other = "https://autre.example.test:" + port;
      await assert.rejects(
        promisify(execFile)(
          process.execPath,
          ["--import", "tsx", "--input-type=module", "-e", script],
          {
            env: {
              ...env,
              FIXTURE_ORIGIN: other,
              OPENLEGI_ALLOWED_ENDPOINTS: other + "=127.0.0.1",
            },
          },
        ),
      );
      assert.deepEqual(seen, ["recherche.example.test:" + port]);
    } finally {
      server.closeAllConnections();
      if (server.listening)
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
