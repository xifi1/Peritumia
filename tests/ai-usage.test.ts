import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runWithAccess, type Access } from "../server/access";
import { generateTurn } from "../server/providers";
import {
  estimateNano,
  receipt,
  reserveNano,
  type CallMeter,
} from "../server/ai-meter";

const mini = "gpt-5.4-mini";
const main = "gpt-5.4";
const sol = "gpt-6.2-sol";
const secret = "FICTIF-ne-jamais-conserver";
const usage = {
  input_tokens: 1000,
  input_tokens_details: { cached_tokens: 400 },
  output_tokens: 100,
};
const counted = { input: 1000, cached: 400, output: 100 };
const answer = {
  type: "message",
  content: [{ type: "output_text", text: secret }],
};
let db: typeof import("../server/store").db;
let service: typeof import("../server/ai-usage");
let dir: string;
const previous = process.env.DATA_DIR;
before(async () => {
  process.env.DATA_DIR = dir = mkdtempSync(join(tmpdir(), "pt-ai-"));
  ({ db } = await import("../server/store"));
  db.exec(
    "CREATE TABLE workspaces(id TEXT PRIMARY KEY); CREATE TABLE trial_workspaces(workspace_id TEXT)",
  );
  service = await import("../server/ai-usage");
});
after(() => {
  db?.close();
  if (previous === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previous;
  rmSync(dir, { recursive: true, force: true });
});

function actor(): Access {
  const workspaceId = randomUUID();
  db.prepare("INSERT INTO workspaces VALUES(?)").run(workspaceId);
  return {
    workspaceId,
    userId: randomUUID(),
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
}
const fixture = (
  meter: CallMeter,
  model = mini,
  mode: "apiKey" | "oauth" = "apiKey",
) =>
  generateTurn(
    "openai",
    secret,
    model,
    secret,
    [{ role: "user", content: secret }],
    [],
    undefined,
    mode,
    meter,
  );
function setBudget(limitCents: number | null) {
  const { workspaceId, revision } = service.readAIUsage();
  service.changeAILimit({ workspaceId, revision, limitCents });
}

test("Tarifs exacts, cache compris, seuil de contexte long et coût inconnu", () => {
  assert.equal(estimateNano(mini, counted), 930_000);
  assert.equal(estimateNano(main, counted), 3_100_000);
  assert.equal(
    estimateNano("gpt-5.4-2026-03-05", { input: 272000, cached: 1, output: 1 }),
    271999 * 2500 + 250 + 15000,
  );
  assert.equal(
    estimateNano(main, { input: 272001, cached: 1, output: 1 }),
    272000 * 5000 + 500 + 22500,
  );
  assert.equal(
    estimateNano("gpt-5.4-mini-2026-03-17", {
      input: 272001,
      cached: 1,
      output: 1,
    }),
    272000 * 750 + 75 + 4500,
  );
  assert.equal(estimateNano("gpt-5.4-inconnu", counted), null);
  assert.equal(reserveNano(mini, 10), 1034 * 750 + 7000 * 4500);
  assert.equal(
    receipt("openai", {
      usage: { ...usage, input_tokens_details: { cached_tokens: 1001 } },
    }).cached,
    null,
  );
  for (const n of [-1, 0.5, "1", Number.MAX_SAFE_INTEGER, null]) {
    const counts = receipt("openai", { usage: { ...usage, output_tokens: n } });
    assert.equal(counts.output, null);
    assert.equal(estimateNano(main, counts), null);
  }
  assert.equal(
    receipt("openai", { model: main, service_tier: "priority", usage }).model,
    null,
  );
  assert.deepEqual(
    receipt("anthropic", {
      usage: {
        input_tokens: 10,
        cache_creation_input_tokens: 20,
        cache_read_input_tokens: 30,
        output_tokens: 3,
      },
    }),
    { input: 60, cached: 30, output: 3 },
  );
});

test("Sol distingue entrée ordinaire, lecture et écriture 30 min sur tout le contexte", () => {
  const counts = receipt("openai", {
    model: sol,
    usage: {
      ...usage,
      input_tokens_details: {
        cached_tokens: 400,
        cache_write_tokens: 200,
        cache_write_tokens_details: { ttl_30m_tokens: 200, ttl_12h_tokens: 0 },
        other: secret,
      },
    },
  });
  assert.deepEqual(counts, { ...counted, model: sol, written: 200 });
  assert.equal(estimateNano(sol, counts), 2_340_000);
  assert.equal(
    estimateNano(sol, { ...counts, input: 272_000 }),
    271_400 * 2000 + 400 * 100 + 200 * 2500 + 100 * 10000,
  );
  assert.equal(
    estimateNano(sol, { ...counts, input: 272_001 }),
    271_401 * 4000 + 400 * 200 + 200 * 5000 + 100 * 15000,
  );
  assert.equal(reserveNano(sol, 272_000 - 1024), 272_000 * 2500 + 7000 * 10000);
  assert.equal(reserveNano(sol, 272_001 - 1024), 272_001 * 5000 + 7000 * 15000);
  assert.equal(reserveNano(sol + "-inconnu", 10), null);
});

test("Sol accepte une écriture omise sans cache et refuse les compteurs incohérents", () => {
  const price = (writes: unknown, details?: unknown, reads = 400) =>
    estimateNano(
      sol,
      receipt("openai", {
        usage: {
          ...usage,
          input_tokens_details: {
            cached_tokens: reads,
            cache_write_tokens: writes,
            cache_write_tokens_details: details,
          },
        },
      }),
    );
  assert.equal(price(0), 2_240_000);
  assert.equal(price(600), 2_540_000);
  assert.equal(price(undefined, undefined, 0), 3_000_000);
  assert.equal(price(null, undefined, 0), null);
  assert.equal(
    price(undefined, { ttl_30m_tokens: 1, ttl_12h_tokens: 0 }, 0),
    null,
  );
  for (const writes of [undefined, null, -1, 0.1, "1", 601, secret])
    assert.equal(price(writes), null);
  assert.equal(price(2, { ttl_30m_tokens: 1, ttl_12h_tokens: 1 }), null);
  assert.equal(price(2, { ttl_30m_tokens: 1, ttl_12h_tokens: 0 }), null);
});

test("Sol libère la réserve au coût connu et la conserve si une lecture est signalée sans compteur d’écriture", async (t) => {
  let sent = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      output: [answer],
      usage:
        ++sent === 1
          ? {
              ...usage,
              input_tokens_details: {
                cached_tokens: 400,
                cache_write_tokens: 200,
              },
            }
          : usage,
    }),
  );
  await runWithAccess(actor(), async () => {
    const track = service.chatUsage("openai", sol, "apiKey");
    const run = () =>
      track(
        () => {},
        (meter) => fixture(meter, sol),
      );
    setBudget(7);
    await assert.rejects(run(), /plafond/);
    assert.equal(sent, 0);
    setBudget(8);
    await run();
    assert.equal(service.readAIUsage().totals[0].heldNano, 0);
    await run();
    const { requests, totals } = service.readAIUsage();
    assert.equal(totals[0].estimatedNano, 2_340_000);
    assert.equal(totals[0].unpriced, 1);
    assert.equal(requests[0].calls[1].costNano, null);
    assert.ok(totals[0].heldNano > 70_000_000);
    await assert.rejects(run(), /plafond/);
    assert.equal(sent, 2);
  });
});

test("Tour d’outil et réponse agrégés sans contenu, identifiant métier ni secret", async (t) => {
  const owner = actor();
  let invoked = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      output: [
        ++invoked === 1
          ? {
              type: "function_call",
              name: secret,
              call_id: secret,
              arguments: "{}",
            }
          : answer,
      ],
      usage,
      model: mini,
    }),
  );
  await runWithAccess(owner, async () => {
    const track = service.chatUsage("openai", mini, "apiKey");
    let transmissions = 0;
    for (let i = 0; i < 2; i++)
      await track(
        () => {
          transmissions++;
        },
        (meter) => fixture(meter),
      );
    const { requests, totals } = service.readAIUsage();
    assert.equal(transmissions, 2);
    assert.equal(requests.length, 1);
    assert.deepEqual(
      requests[0].calls.map((c) => c.state),
      ["tools", "answer"],
    );
    assert.equal(requests[0].estimatedNano, 1_860_000);
    assert.equal(totals[0].estimatedNano, requests[0].estimatedNano);
    assert.deepEqual(
      [requests[0].input, requests[0].cached, requests[0].output],
      [2000, 800, 200],
    );
    assert.deepEqual(
      [totals[0].attempts, totals[0].requests, totals[0].heldNano],
      [2, 1, 0],
    );
    const records = JSON.stringify(
      db
        .prepare("SELECT * FROM ai_calls WHERE workspace_id=?")
        .all(owner.workspaceId),
    );
    for (const text of [secret, owner.userId, owner.sessionId])
      assert.ok(!records.includes(text));
  });
  assert.equal(
    runWithAccess(actor(), () => service.readAIUsage().requests.length),
    0,
  );
});

test("Échecs de transport, réponse non analysable, compteurs absents ou partiels", async (t) => {
  const responses = [
    () => {
      throw Error(secret);
    },
    () => Response.json({ error: secret, usage }, { status: 429 }),
    () =>
      Response.json({
        output: [{ type: "function_call", arguments: secret }],
        usage,
      }),
    () => Response.json({ output: [answer], status: "incomplete" }),
    () =>
      Response.json({
        output: [answer],
        usage: { input_tokens: 65, output_tokens: 7 },
      }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift()!());
  await runWithAccess(actor(), async () => {
    const track = service.chatUsage("openai", mini, "apiKey");
    const run = () =>
      track(
        () => {},
        (meter) => fixture(meter),
      );
    for (let i = 0; i < 3; i++)
      await assert.rejects(run(), (e: Error) => !e.message.includes(secret));
    await run();
    await run();
    const {
      totals: [total],
      requests: [group],
    } = service.readAIUsage();
    assert.equal(total.failed, 3);
    assert.equal(total.partial, 3);
    assert.equal(total.unpriced, 3);
    assert.equal(total.estimatedNano, 1_860_000);
    assert.ok(total.heldNano > 0);
    assert.deepEqual(
      group.calls.map((c) => c.state),
      ["failed", "failed", "failed", "incomplete", "answer"],
    );
    assert.equal(group.calls[4].cached, null);
    assert.equal(group.calls[4].input, 65);
    assert.ok(!JSON.stringify(group).includes(secret));
    setBudget(8);
    await assert.rejects(run(), /plafond/);
  });
});

test("Plafond transactionnel par espace et par tour, y compris les appels en vol et les compteurs inconnus", async (t) => {
  let count = 0;
  let release!: () => void;
  const pendingResponse = new Promise<void>((resolve) => {
    release = resolve;
  });
  t.mock.method(globalThis, "fetch", async () => {
    count++;
    await pendingResponse;
    return Response.json({ output: [answer], usage });
  });
  await runWithAccess(actor(), async () => {
    const track = service.chatUsage("openai", mini, "apiKey");
    let sent = 0;
    const run = () =>
      track(
        () => {
          sent++;
        },
        (meter) => fixture(meter),
      );
    setBudget(4);
    const first = run();
    const pending = service.readAIUsage().totals[0];
    assert.ok(pending.heldNano > 31_500_000);
    await assert.rejects(run(), /plafond/);
    await assert.rejects(
      service.chatUsage(
        "openai",
        mini,
        "apiKey",
      )(
        () => {},
        (m) => fixture(m),
      ),
      /plafond/,
    );
    assert.equal(sent, 1);
    assert.equal(count, 1);
    release();
    await first;
    assert.equal(service.readAIUsage().totals[0].heldNano, 0);
    await run();
    assert.equal(count, 2);
    setBudget(0);
    await assert.rejects(run(), /plafond/);
    await assert.rejects(
      service.chatUsage(
        "openai",
        secret,
        "apiKey",
      )(
        () => {},
        (m) => fixture(m, secret),
      ),
      /tarif/,
    );
    assert.equal(count, 2);
    setBudget(null);
    await service.chatUsage(
      "openai",
      secret,
      "apiKey",
    )(
      () => {},
      (m) => fixture(m, secret),
    );
    assert.equal(service.readAIUsage().totals[0].unbounded, 1);
    assert.ok(!JSON.stringify(service.readAIUsage()).includes(secret));
    setBudget(1000);
    await assert.rejects(run(), /sans tarif ni réserve/);
  });
});

test("Le plafond OpenAI n’affecte ni ChatGPT sur forfait ni les autres fournisseurs", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("/responses")
      ? new Response(
          "data: " +
            JSON.stringify({
              type: "response.completed",
              response: {
                status: "completed",
                model: mini,
                output: [answer],
                usage,
              },
            }) +
            "\n\n",
          { headers: { "Content-Type": "text/event-stream" } },
        )
      : Response.json({
          choices: [{ message: { content: secret } }],
          usage: { prompt_tokens: 120, completion_tokens: 10 },
        }),
  );
  await runWithAccess(actor(), async () => {
    setBudget(0);
    await service.chatUsage(
      "openai",
      mini,
      "oauth",
    )(
      () => {},
      (m) => fixture(m, mini, "oauth"),
    );
    await service.chatUsage(
      "mistral",
      secret,
      "apiKey",
    )(
      () => {},
      (m) =>
        generateTurn(
          "mistral",
          secret,
          secret,
          "test",
          [],
          [],
          undefined,
          "apiKey",
          m,
        ),
    );
    const result = service.readAIUsage();
    assert.equal(result.totals.length, 2);
    assert.equal(result.totals.find((t) => t.mode === "oauth")?.input, 1000);
    assert.equal(
      result.totals.find((t) => t.provider === "mistral")?.output,
      10,
    );
    assert.ok(
      result.requests.every(
        (r) => r.estimatedNano === null && r.calls[0].heldNano === null,
      ),
    );
  });
});

test("Seuls les administrateurs autorisés accèdent aux compteurs et au plafond de l’espace", async () => {
  const admin = actor();
  for (const role of ["reader", "editor"] as const) {
    runWithAccess({ ...admin, role }, () => {
      assert.throws(() => service.readAIUsage(), /administrateur/);
      assert.throws(() => service.changeAILimit({}), /administrateur/);
    });
  }
  runWithAccess(admin, () => {
    const data = {
      workspaceId: admin.workspaceId,
      revision: 0,
      limitCents: 100,
    };
    assert.throws(
      () => service.changeAILimit({ ...data, workspaceId: randomUUID() }),
      /changé/,
    );
    assert.throws(() => service.changeAILimit({ ...data, limitCents: 1.5 }));
    service.changeAILimit(data);
    assert.throws(() => service.changeAILimit(data), /changé/);
    assert.equal(service.readAIUsage().limitCents, 100);
  });
  const trial = actor();
  db.prepare("INSERT INTO trial_workspaces VALUES(?)").run(trial.workspaceId);
  runWithAccess(trial, () =>
    assert.throws(() => service.readAIUsage(), /essai/),
  );
  let valid = true;
  const member = { ...admin, role: "editor" as const, validate: () => valid };
  await runWithAccess(member, async () => {
    await service.chatUsage(
      "openai",
      mini,
      "apiKey",
    )(
      () => {},
      async (meter) => {
        meter.start(120);
        valid = false;
        meter.receive(counted);
        return { text: secret, calls: [], raw: null, truncated: false };
      },
    );
    assert.throws(() => service.readAIUsage(), /session/);
  });
  runWithAccess(admin, () =>
    assert.equal(service.readAIUsage().totals[0].estimatedNano, 930000),
  );
});

test("Le mois précédent est distinct du budget courant, y compris en janvier", async (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2027-01-01T00:01:00Z"),
  });
  await runWithAccess(actor(), async () => {
    const current = service.readAIUsage();
    assert.equal(current.currentMonth, "2027-01");
    assert.equal(current.previousMonth, "2026-12");
    db.prepare(
      `INSERT INTO ai_calls(workspace_id,request_id,step,started,provider,mode,model,state,held)
      VALUES(?,?,?,?,?,?,?,'failed',?)`,
    ).run(
      current.workspaceId,
      randomUUID(),
      0,
      current.previousMonth + "-28T23:59:59Z",
      "openai",
      "apiKey",
      mini,
      120000000,
    );
    setBudget(4);
    assert.equal(service.readAIUsage().requests.length, 0);
    const previous = service.readAIUsage({ month: current.previousMonth });
    assert.equal(previous.totals[0].heldNano, 120000000);
    assert.equal(previous.totals[0].estimatedNano, null);
    assert.equal(previous.totals[0].input, null);
    assert.equal(previous.requests[0].cached, null);
    assert.throws(
      () => service.readAIUsage({ month: "1900-01" }),
      /deux derniers/,
    );
    for (let i = 0; i < 21; i++)
      await service.chatUsage(
        "openai",
        mini,
        "apiKey",
      )(
        () => {},
        async (meter) => {
          meter.start(0);
          meter.receive({ input: 10, cached: 0, output: 1 });
          return { text: "ok", calls: [], raw: null, truncated: false };
        },
      );
    assert.equal(service.readAIUsage().totals[0].requests, 21);
    assert.equal(service.readAIUsage().requests.length, 20);
    assert.equal(service.readAIUsage({ page: 1 }).requests.length, 1);
    t.mock.timers.setTime(Date.parse("2027-02-01T00:00:00Z"));
    service.expireAIUsage();
    const stored = () =>
      db
        .prepare("SELECT count(*) n FROM ai_calls WHERE workspace_id=?")
        .get(current.workspaceId)?.n;
    assert.equal(stored(), 21);
    assert.equal(service.readAIUsage({ month: "2027-01" }).requests.length, 20);
    assert.equal(service.readAIUsage().limitCents, 4);
    db.prepare("DELETE FROM workspaces WHERE id=?").run(current.workspaceId);
    assert.equal(stored(), 0);
    assert.equal(
      db
        .prepare("SELECT 1 FROM ai_limits WHERE workspace_id=?")
        .get(current.workspaceId),
      undefined,
    );
  });
});
