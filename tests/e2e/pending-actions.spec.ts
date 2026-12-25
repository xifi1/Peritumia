import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, register } from "./fixtures";

const headers = { "x-peritumia-client": "local" };

test("À traiter · conserver le clavier après une échéance, sans le reprendre pendant une actualisation", async ({
  page,
}) => {
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post("/api" + path, { headers, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const matter = await post("/matters", {
    title: "Échéances fictives",
    client: "Client fictif",
    area: "Civil",
    visibility: "private",
  });
  const imported = await page.request.post("/api/import", {
    headers,
    multipart: {
      matterId: matter.id,
      file: {
        name: "planning.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Dates fictives du dossier."),
      },
    },
  });
  expect(imported.ok()).toBeTruthy();
  const piece = await imported.json();
  const path = "/matters/" + matter.id + "/deadlines";
  const { currentUserId } = await (
    await page.request.get("/api" + path + "/members", { headers })
  ).json();
  for (const n of [1, 2, 3])
    await post(path, {
      id: randomUUID(),
      expected: 0,
      content: {
        title: "Tâche " + n,
        dueDate: "2020-04-0" + n,
        assigneeId: currentUserId,
        pieceId: piece.id,
        page: 1,
        reminderDays: null,
        completed: false,
      },
    });

  await page.goto("/app");
  const list = page.getByRole("region", { name: "À traiter", exact: true });
  const refresh = list.getByRole("button", { name: "Actualiser", exact: true });
  const task = (n: number) =>
    list.getByRole("button", {
      name: new RegExp("Traiter l’échéance · Tâche " + n),
    });
  const dialog = page.getByRole("dialog", { name: "Traiter l’échéance" });
  const finish = dialog.getByRole("button", {
    name: "Marquer l’échéance comme traitée",
  });
  await task(1).press("Enter");
  await finish.press("Enter");
  await expect(task(1)).toHaveCount(0);
  await expect(task(2)).toBeFocused();
  await expect(task(2)).toBeInViewport();

  // Hold the refresh until the user moves to a different button.
  await page.keyboard.press("Enter");
  await expect(finish).toBeEnabled();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/pending-actions", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await finish.press("Enter");
    await expect(dialog).toBeHidden();
    await refresh.focus();
  } finally {
    release();
  }
  await expect(task(2)).toHaveCount(0);
  await expect(refresh).toBeFocused();
  await page.unroute("**/api/pending-actions");

  await task(3).press("Enter");
  await finish.press("Enter");
  await expect(list).toContainText("Tout est à jour.");
  await expect(refresh).toBeFocused();
  await expect(refresh).toBeInViewport();
});

test("Traiter un visa, un dépôt et une échéance de trois dossiers depuis l’accueil", async ({
  context,
  browser,
  baseURL,
}) => {
  const author = context.request;
  const post = async (path: string, data: unknown) => {
    const response = await author.post("/api" + path, { headers, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const matter = (title: string) =>
    post("/matters", {
      title,
      client: "Client fictif",
      area: "Civil",
      visibility: "team",
    });
  const email = "relecture-" + randomUUID() + "@example.test";
  const invitation = await post("/account/invitations", {
    email,
    role: "editor",
  });
  const reviewer = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  try {
    const member = await register(reviewer.request, {
      name: "Camille",
      email,
      invitation: invitation.token,
    });
    const reviewerId = member.identity.user.id;
    const docMatter = await matter("Affaire Rivage");
    const doc = await post("/drafts", {
      title: "Conclusions Rivage",
      matterId: docMatter.id,
      html: "<p>Texte à viser</p>",
    });
    const versions = "/office/drafts/" + doc.id + "/versions";
    const [first] = await (
      await author.get("/api" + versions, { headers })
    ).json();
    await post(versions + "/" + first.id + "/approvals", {
      id: randomUUID(),
      reviewerId,
    });
    await post("/drafts", { ...doc, html: "<p>Seconde rédaction</p>" });

    const collecting = await matter("Dossier Lenoir");
    const client = "/matters/" + collecting.id + "/client";
    const request = await post(client + "/requests", {
      id: randomUUID(),
      expected: 0,
      label: "Attestation",
      provider: "Client",
      received: false,
      pieceId: null,
    });
    const link = await post(client + "/deposits", {
      days: 1,
      requests: [request],
    });
    const portal = "/api/client-deposits";
    const publicHeaders = { ...headers, authorization: "Bearer " + link.token };
    const { items } = await (
      await author.get(portal, { headers: publicHeaders })
    ).json();
    const upload = await author.post(portal + "/" + items[0].id, {
      headers: { ...publicHeaders, "x-deposit-receipt": randomUUID() },
      multipart: {
        file: {
          name: "attestation.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Attestation fictive"),
        },
      },
    });
    expect(upload.ok(), await upload.text()).toBeTruthy();

    const page = await reviewer.newPage();
    const actions = page.getByRole("region", {
      name: "À traiter",
      exact: true,
    });
    const action = (name: RegExp) => actions.getByRole("button", { name });
    const initial = page.waitForResponse("**/api/state");
    await page.goto("/app");
    await initial;
    await expect(action(/Viser le document/)).toContainText("Affaire Rivage");
    await expect(action(/Examiner la pièce/)).toContainText("Dossier Lenoir");

    // The colleague assigns a deadline with a new source after the page loaded.
    const calendar = await matter("Affaire Colbert");
    const imported = await author.post("/api/import", {
      headers,
      multipart: {
        matterId: calendar.id,
        file: {
          name: "convocation.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Réunion du 12 mars."),
        },
      },
    });
    const piece = await imported.json();
    const deadlines = "/matters/" + calendar.id + "/deadlines";
    const { currentUserId } = await (
      await author.get("/api" + deadlines + "/members", { headers })
    ).json();
    for (const assigneeId of [reviewerId, currentUserId]) {
      await post(deadlines, {
        id: randomUUID(),
        expected: 0,
        content: {
          title:
            assigneeId === reviewerId
              ? "Confirmer la réunion"
              : "Suivi de l’auteur",
          dueDate: "2020-03-12",
          assigneeId,
          pieceId: piece.id,
          page: 1,
          reminderDays: null,
          completed: false,
        },
      });
    }

    await action(/Actualiser/).click();
    await expect(action(/Traiter l’échéance/)).toContainText("Affaire Colbert");
    await expect(actions).not.toContainText("Suivi de l’auteur");
    await expect(action(/Viser le document/)).toContainText("Affaire Rivage");
    await expect(action(/Examiner la pièce/)).toContainText("Dossier Lenoir");
    await action(/Viser le document/).click();
    const history = page.getByRole("dialog", {
      name: "Historique du document",
    });
    await expect(
      history.getByRole("heading", { name: "Visa de la version 1" }),
    ).toBeVisible();
    await history
      .getByRole("button", { name: "Valider le bon à envoyer" })
      .click();
    await expect(
      history.getByRole("region", { name: "Visa de la version" }),
    ).toContainText("Bon à envoyer");
    await page.keyboard.press("Escape");
    await expect(action(/Viser le document/)).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await action(/Traiter l’échéance/).click();
    const deadline = page.getByRole("dialog", { name: "Traiter l’échéance" });
    await expect(deadline).not.toContainText("Suivi de l’auteur");
    await deadline.getByRole("button", { name: /Ouvrir la source/ }).click();
    await expect(
      page.getByRole("dialog", { name: "convocation.txt" }),
    ).toContainText("Réunion du 12 mars");
    await page.keyboard.press("Escape");
    await deadline
      .getByRole("button", { name: "Marquer l’échéance comme traitée" })
      .click();
    await expect(action(/Traiter l’échéance/)).toHaveCount(0);
    await expect(action(/Examiner la pièce/)).toBeFocused();
    await action(/Examiner la pièce/).click();
    const deposit = page.getByRole("dialog", { name: "Examiner la pièce" });
    await expect(deposit).toContainText("attestation.txt");
    await deposit.getByRole("button", { name: "Accepter au dossier" }).click();
    await expect(actions).toContainText("Tout est à jour.");
    await expect(action(/Actualiser/)).toBeFocused();
    await page.reload();
    await expect(actions).toContainText("Tout est à jour.");
    const remaining = await (
      await author.get("/api/pending-actions", { headers })
    ).json();
    expect(remaining).toMatchObject([
      { kind: "deadline", title: "Suivi de l’auteur" },
    ]);
  } finally {
    await reviewer.close();
  }
});
