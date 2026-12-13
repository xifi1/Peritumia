import { test, expect } from "@playwright/test";
import { register } from "./fixtures";
import mammoth from "mammoth";
const headers = { "x-peritumia-client": "local" };

test("Visa sur une version Word partagée, correction et accès du relecteur désigné", async ({
  browser,
  page,
}) => {
  const author = page.context().request;
  const team = await register(author, {
    kind: "team",
    workspaceName: "Cabinet visa",
    name: "Camille",
  });
  const reviewer = await browser.newContext({
    baseURL: "http://127.0.0.1:5175",
  });
  const outsider = await browser.newContext({
    baseURL: "http://127.0.0.1:5175",
  });
  try {
    const email = `visa-${crypto.randomUUID()}@example.test`;
    const invite = await (
      await author.post("/api/account/invitations", {
        headers,
        data: { email, role: "editor" },
      })
    ).json();
    const colleague = await register(reviewer.request, {
      email,
      name: "Dominique",
      invitation: invite.token,
    });
    await register(outsider.request);
    const matter = await (
      await author.post("/api/matters", {
        headers,
        data: {
          title: "Affaire Durand",
          client: "Durand",
          area: "Civil",
          visibility: "team",
        },
      })
    ).json();
    const doc = await (
      await author.post("/api/drafts", {
        headers,
        data: {
          title: "Conclusions Durand",
          html: "<p>Première rédaction</p>",
          matterId: matter.id,
        },
      })
    ).json();
    const base = `/api/office/drafts/${doc.id}`;
    const versions = async () =>
      (await (await author.get(base + "/versions", { headers })).json()) as {
        id: string;
      }[];
    const first = (await versions())[0].id;
    const url = base + "/versions/" + first + "/approvals";
    expect(
      (await outsider.request.get(base + "/approvals", { headers })).status(),
    ).toBe(404);
    expect(
      (
        await author.post(url, {
          headers,
          data: { id: crypto.randomUUID(), reviewerId: team.identity.user.id },
        })
      ).status(),
    ).toBe(400);
    await page.goto("/app");
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Historique de Conclusions Durand" })
      .click();
    const history = page.getByRole("dialog", {
      name: "Historique du document",
    });
    await history
      .getByLabel("Relecteur du cabinet")
      .selectOption(colleague.identity.user.id);
    await history.getByRole("button", { name: "Demander le visa" }).click();
    await expect(
      history.getByRole("region", { name: "Visa de la version" }),
    ).toContainText("Visa demandé");
    const approval = (
      await (await author.get(base + "/approvals", { headers })).json()
    ).requests[0];
    const decide = url + "/" + approval.id;
    const workload = await author.get("/api/practice-dashboard", { headers });
    expect(workload.ok()).toBe(true);
    expect((await workload.json()).actions).toContainEqual(
      expect.objectContaining({
        kind: "approval",
        draftId: doc.id,
        id: first,
        assigneeId: colleague.identity.user.id,
        assigneeName: "Dominique",
      }),
    );
    expect(
      (
        await reviewer.request.get("/api/practice-dashboard", { headers })
      ).status(),
    ).toBe(403);
    expect(
      (
        await author.post(decide, { headers, data: { state: "approved" } })
      ).status(),
    ).toBe(403);
    const reviewerPage = await reviewer.newPage();
    await reviewerPage.goto("/app");
    await reviewerPage
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await reviewerPage
      .getByRole("region", { name: "Mes visas à traiter" })
      .getByRole("button", { name: /Conclusions Durand/ })
      .click();
    const visa = reviewerPage.getByRole("region", {
      name: "Visa de la version",
    });
    await visa
      .getByRole("button", { name: "Valider le bon à envoyer" })
      .click();
    await expect(visa).toContainText("Bon à envoyer");
    const after = await author.get("/api/practice-dashboard", { headers });
    expect((await after.json()).actions).toHaveLength(0);
    await history.getByRole("button", { name: "Actualiser le visa" }).click();
    await expect(
      history.getByRole("region", { name: "Visa de la version" }),
    ).toContainText("Bon à envoyer");
    expect(
      (
        await reviewer.request.post(decide, {
          headers,
          data: { state: "corrections", comment: "Décision concurrente" },
        })
      ).status(),
    ).toBe(409);
    expect(
      await (
        await reviewer.request.get("/api/office/assigned-approvals", {
          headers,
        })
      ).json(),
    ).toEqual([]);
    await author.post("/api/drafts", {
      headers,
      data: { ...doc, html: "<p>Nouvelle rédaction</p>" },
    });
    const second = (await versions())[0].id;
    await page.reload();
    await page
      .getByRole("button", { name: "Mes documents", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Historique de Conclusions Durand" })
      .click();
    await expect(
      history.getByRole("button", { name: /^Version 2/ }),
    ).toContainText("À relire");
    await expect(
      history.getByRole("button", { name: /^Version 1/ }),
    ).toContainText("Bon à envoyer");
    const approvedWord = await author.get(
      base + "/versions/" + first + "/docx",
      { headers },
    );
    const text = (
      await mammoth.extractRawText({ buffer: await approvedWord.body() })
    ).value;
    expect(text).toContain("Première rédaction");
    expect(text).not.toContain("Nouvelle rédaction");
    const secondUrl = base + "/versions/" + second + "/approvals";
    const secondRequest = {
      id: crypto.randomUUID(),
      reviewerId: colleague.identity.user.id,
    };
    expect(
      (await author.post(secondUrl, { headers, data: secondRequest })).status(),
    ).toBe(201);
    expect(
      (await author.post(secondUrl, { headers, data: secondRequest })).ok(),
    ).toBeTruthy();
    expect(
      (
        await author.post(secondUrl, {
          headers,
          data: { ...secondRequest, id: crypto.randomUUID() },
        })
      ).status(),
    ).toBe(409);
    const correctionUrl = secondUrl + "/" + secondRequest.id;
    expect(
      (
        await reviewer.request.post(correctionUrl, {
          headers,
          data: { state: "corrections" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await reviewer.request.post(correctionUrl, {
          headers,
          data: { state: "corrections", comment: "Revoir le montant." },
        })
      ).ok(),
    ).toBeTruthy();
    const roleChange = await author.patch(
      "/api/account/members/" + colleague.identity.user.id,
      { headers, data: { role: "reader" } },
    );
    expect(roleChange.ok()).toBeTruthy();
    expect(
      (
        await reviewer.request.post(correctionUrl, {
          headers,
          data: { state: "approved" },
        })
      ).status(),
    ).toBe(403);
    const privateMatter = await (
      await author.post("/api/matters", {
        headers,
        data: {
          title: "Consultation personnelle",
          client: "Test",
          area: "Civil",
          visibility: "private",
        },
      })
    ).json();
    const privateDoc = await (
      await author.post("/api/drafts", {
        headers,
        data: {
          title: "Note privée",
          html: "<p>Note</p>",
          matterId: privateMatter.id,
        },
      })
    ).json();
    const privateBase = `/api/office/drafts/${privateDoc.id}`;
    expect(
      (
        await reviewer.request.get(privateBase + "/approvals", { headers })
      ).status(),
    ).toBe(404);
    const [privateVersion] = await (
      await author.get(privateBase + "/versions", { headers })
    ).json();
    expect(
      (
        await author.post(
          privateBase + "/versions/" + privateVersion.id + "/approvals",
          { headers, data: secondRequest },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await reviewer.close();
    await outsider.close();
  }
});
