import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Duplex } from "node:stream";
import { once } from "node:events";
import express from "express";
import { runWithAccess, type Access } from "../server/access";
import { allowedImapHosts, imapSession, type Mailbox } from "../server/imap";
import type { AgentPlan } from "../shared/agents";

test("IMAP · lecture seule, trames fragmentées, UID et taille des littéraux", async () => {
  process.env.PERITUMIA_IMAP_HOSTS =
    "mail.example.test,127.0.0.1,https://no.example.test,localhost, *.exemple.test";
  assert.deepEqual(allowedImapHosts(), ["mail.example.test"]);
  const box: Mailbox = {
    host: "mail.example.test",
    login: "alice",
    password: 'mot"test',
    folder: "INBOX",
    revision: randomUUID(),
  };
  const raw = "From: client@example.test\r\nSubject: Justificatif\r\n\r\n";
  function fake(data: string, size = Buffer.byteLength(data)) {
    const commands: string[] = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _, cb) {
        const line = String(chunk),
          tag = line.split(" ")[0];
        commands.push(line);
        const answer = line.includes("EXAMINE")
          ? "* 12 EXISTS\r\n* OK [UIDVALIDITY 98] UIDs\r\n"
          : line.includes("FETCH")
            ? "* 12 FETCH (RFC822.SIZE 900 BODY[] {" +
              size +
              "}\r\n" +
              data +
              " UID 12)\r\n"
            : "";
        this.push(Buffer.from(answer.slice(0, 39)));
        this.push(Buffer.from(answer.slice(39) + tag + " OK done\r\n"));
        cb();
      },
    });
    socket.push("* OK server\r\n");
    return { socket, commands };
  }
  const f = fake(raw);
  const items = await imapSession(f.socket, box, "list");
  assert.ok(!Buffer.isBuffer(items));
  assert.equal(items[0].id, "98-12");
  assert.equal(items[0].subject, "Justificatif");
  assert.equal(items[0].from, "client@example.test");
  assert.match(f.commands[1], /EXAMINE/);
  assert.match(f.commands[2], /BODY\.PEEK/);
  const message = raw + "A3 OK message\r\nLe document";
  assert.deepEqual(
    await imapSession(fake(message).socket, box, { id: "98-12" }),
    Buffer.from(message),
  );
  await assert.rejects(imapSession(fake(raw).socket, box, { id: "97-12" }), {
    status: 409,
  });
  await assert.rejects(
    imapSession(fake(raw, 26000000).socket, box, { id: "98-12" }),
    { status: 413 },
  );
  await assert.rejects(
    imapSession(fake(raw).socket, { ...box, folder: "INBOX\r\n" }, "list"),
  );
});

test("Agents et connexions · droits, déclenchements, rotation et agenda Microsoft simulé", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "peritumia-agent-"));
  process.env.DATA_DIR = root;
  process.env.PERITUMIA_MICROSOFT_CLIENT_ID = randomUUID();
  const { db, put, saveImportedPiece, get } = await import("../server/store");
  await import("../server/auth");
  await import("../server/version-approvals");
  const { changeAgent, agentView, agentTick, setupAgents } =
    await import("../server/agents");
  const { procedureView } = await import("../server/procedures");
  const { saveDeadline } = await import("../server/deadlines");
  const { connectionsApi } = await import("../server/connections");
  const { readPersonalCredential, writePersonalCredential } =
    await import("../server/credentials");
  setupAgents();
  const userId = randomUUID(),
    workspaceId = randomUUID(),
    mid = randomUUID();
  const access: Access = {
    userId,
    workspaceId,
    sessionId: randomUUID(),
    role: "admin",
    validate: () => true,
  };
  db.prepare("INSERT INTO workspaces VALUES(?,?,?)").run(
    workspaceId,
    "Bureau",
    "team",
  );
  db.prepare("INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)").run(
    userId,
    "Alice",
    "alice@example.test",
    "unused",
  );
  db.prepare("INSERT INTO memberships VALUES(?,?,?)").run(
    userId,
    workspaceId,
    "admin",
  );
  t.after(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });
  const now = Date.now(),
    piece = randomUUID(),
    id = randomUUID(),
    deadline = randomUUID();
  const plan: AgentPlan = {
    name: "Facturation",
    terms: "créance, facture",
    source: "pieces",
    instruction: "{{client}} · {{nombre}}",
    days: 5,
    rhythm: "change",
    template: "recouvrement",
    revision: 1,
    assignee: userId,
    automatic: true,
  };
  runWithAccess(access, () => {
    const matter = {
      id: mid,
      title: "Affaire",
      visibility: "team",
      reference: "AFF01",
      client: "Durand <test>",
    };
    put("matters", matter);
    changeAgent(mid, { action: "create", id, plan }, now);
    saveImportedPiece({
      id: piece,
      matterId: mid,
      name: "Texte",
      pages: [{ number: 1, text: "CREANCE fictive" }],
      createdAt: "",
      size: 5,
    });
    agentTick(now + 61000);
    agentTick(now + 122000);
    const a = agentView(mid).agents[0];
    assert.match(a.report!.text, /Durand <test> · 1/);
    assert.equal(a.report!.started, true);
    assert.equal(procedureView(mid).runs.length, 1);
    assert.equal(a.report!.procedureId, procedureView(mid).runs[0].id);
    assert.throws(
      () => changeAgent(mid, { id, action: "start", version: a.version }),
      { status: 409 },
    );
    const note = changeAgent(mid, { id, action: "draft", version: a.version });
    assert.match(note.draft!.html, /&lt;test&gt;/);
    assert.throws(
      () => changeAgent(mid, { id, action: "review", version: a.version }),
      { status: 409 },
    );
    assert.ok(get("drafts", note.draft!.id));
    const update = {
      action: "update",
      id,
      version: note.agents[0].version,
      plan: {
        ...plan,
        name: "Impayés",
        source: "context",
        terms: "créance fictive",
        automatic: false,
      },
    };
    const updated = changeAgent(mid, update);
    assert.equal(updated.agents[0].plan.name, "Impayés");
    assert.equal(updated.agents[0].report, undefined);
    assert.throws(() => changeAgent(mid, update), { status: 409 });
    const result = changeAgent(
      mid,
      { action: "run", id, version: updated.agents[0].version },
      now,
    );
    assert.match(result.agents[0].report!.text, /Vocabulaire commun/);
    const daily = randomUUID();
    changeAgent(
      mid,
      {
        id: daily,
        action: "create",
        plan: {
          ...plan,
          source: "deadlines",
          rhythm: "daily",
          terms: "",
          automatic: false,
        },
      },
      now,
    );
    saveDeadline(mid, {
      id: deadline,
      expected: 0,
      content: {
        pieceId: piece,
        title: "Audience confidentielle",
        dueDate: "2020-05-04",
        page: 1,
        assigneeId: userId,
        completed: false,
        reminderDays: 3,
      },
    });
    agentTick(now + 86401000);
    const b = agentView(mid).agents.find((a) => a.id === daily)!;
    assert.match(b.report!.text, /En retard/);
    assert.equal(procedureView(mid).runs.length, 1);
    changeAgent(mid, { id: daily, version: b.version, action: "pause" });
    agentTick(now + 2 * 86401000);
    assert.equal(
      agentView(mid).agents.find((a) => a.id === daily)?.checked,
      b.checked,
    );
  });
  assert.throws(
    () => runWithAccess({ ...access, role: "reader" }, () => agentView(mid)),
    { status: 403 },
  );
  assert.throws(
    () =>
      runWithAccess({ ...access, workspaceId: randomUUID() }, () =>
        agentView(mid),
      ),
    { status: 404 },
  );
  const app = express();
  app.use(express.json());
  app.use((_, __, next) => runWithAccess(access, next));
  app.use(connectionsApi);
  app.use(((e, _, res, next) =>
    res
      .status(e.status || 500)
      .json({ error: e.message })) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const native = globalThis.fetch;
  async function call(
    path: string,
    body?: object,
    expected = 200,
    actor = String(userId),
  ) {
    const response = await native(
      "http://127.0.0.1:" +
        (addr as { port: number }).port +
        path +
        "?" +
        new URLSearchParams({ userId: actor, workspaceId }),
      {
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
        headers: { "Content-Type": "application/json" },
      },
    );
    const v = await response.json();
    assert.equal(response.status, expected, JSON.stringify(v));
    return v;
  }
  let calendarId = "calendar-1";
  let sent = "",
    refreshed = false;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const u = new URL(input);
      if (u.hostname === "login.microsoftonline.com") {
        if (u.pathname.endsWith("/devicecode"))
          return Response.json({
            device_code: "internal",
            user_code: "ABC",
            expires_in: 900,
            interval: 2,
          });
        refreshed = String(init.body).includes("grant_type=refresh_token");
        return Response.json({
          access_token: "test-only",
          refresh_token: "other",
          expires_in: refreshed ? 3600 : 5,
        });
      }
      assert.equal(u.hostname, "graph.microsoft.com");
      assert.equal(init.redirect, "error");
      if (u.pathname.endsWith("/calendar"))
        return Response.json({ id: calendarId });
      if (u.pathname.endsWith("/events")) {
        sent = String(init.body);
        return Response.json({ id: "copy-1" });
      }
      if (u.pathname.endsWith("/calendarView"))
        return Response.json({
          value: [
            {
              id: "copy-1",
              subject: "Rappel",
              isAllDay: true,
              start: {
                dateTime: "2027-01-02T00:00:00",
                timeZone: "Romance Standard Time",
              },
            },
          ],
        });
      if (u.pathname.endsWith("/$value"))
        return new Response("Subject: Confirmation\r\n\r\nBonjour");
      return Response.json({
        value: [
          { id: "msg-1", subject: "Courrier", receivedDateTime: "2027-01-02" },
        ],
      });
    },
  );
  await call("/", undefined, 409, randomUUID());
  await call("/imap", { host: "mail.example.test" }, 409, randomUUID());
  const pending = await call("/device", { mail: true, calendar: false });
  await call("/cancel", { revision: pending.revision });
  await call("/confirm", { revision: pending.revision }, 409);
  const c = await call("/device", { mail: true, calendar: true });
  assert.equal(c.code, "ABC");
  assert.ok(!JSON.stringify(c).includes("internal"));
  assert.ok((await call("/confirm", { revision: c.revision })).waiting);
  runWithAccess(access, () =>
    writePersonalCredential("microsoft-device", {
      ...readPersonalCredential<object>("microsoft-device"),
      next: 0,
    }),
  );
  const { state } = await call("/confirm", { revision: c.revision });
  const revision = state.outlook.revision;
  assert.ok(!JSON.stringify(state).includes("test-only"));
  const params = { revision, source: "outlook" };
  assert.equal((await call("/mail", params)).messages[0].subject, "Courrier");
  assert.ok(refreshed);
  assert.match(
    Buffer.from(
      (await call("/mail", { ...params, id: "msg-1" })).eml,
      "base64",
    ).toString(),
    /Confirmation/,
  );
  await call("/export", { revision, mid, id: deadline, expected: 2 }, 409);
  assert.equal(sent, "");
  await call("/export", { revision, mid, id: deadline, expected: 1 });
  assert.doesNotMatch(sent, /Durand|Audience|AFF01/);
  assert.match(sent, /2020-05-04/);
  await call("/export", { revision, mid, id: deadline, expected: 1 }, 409);
  const { events } = await call("/calendar", { revision, mid });
  assert.equal(events[0].localId, deadline);
  assert.equal(events[0].date, "2027-01-02");
  calendarId = "calendar-2";
  const separate = await call("/calendar", { revision, mid });
  assert.equal(separate.events[0].localId, undefined);
  assert.notEqual(separate.events[0].id, events[0].id);
  const imported = separate.events[0];
  runWithAccess(access, () =>
    saveDeadline(mid, {
      id: imported.id,
      outlookCalendar: imported.calendar,
      expected: 0,
      content: {
        pieceId: piece,
        title: imported.label,
        dueDate: imported.date,
        page: 1,
        assigneeId: userId,
        completed: false,
        reminderDays: 3,
      },
    }),
  );
  await call("/export", { revision, mid, id: imported.id, expected: 1 }, 409);
  await call("/disconnect", { source: "outlook", revision: randomUUID() }, 409);
  await call("/disconnect", { source: "outlook", revision }, 409, randomUUID());
  await call("/disconnect", { source: "outlook", revision });
  await call("/mail", params, 409);
  db.prepare("UPDATE memberships SET role='reader' WHERE user_id=?").run(
    userId,
  );
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM local_agents").get()?.n,
    0,
  );
});
