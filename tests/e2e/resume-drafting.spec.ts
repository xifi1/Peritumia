import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";

const headers = { "x-peritumia-client": "local" };

async function seedInput(page: Page, key: string, values: object) {
  const identity = await page.request.get("/api/auth/me", { headers });
  expect(identity.ok(), await identity.text()).toBe(true);
  const { user, workspace } = await identity.json();
  const saved = await page.request.post("/api/input-drafts", {
    headers,
    data: {
      userId: user.id,
      workspaceId: workspace.id,
      matterId: "",
      key,
      revision: 0,
      values,
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
}

test("L’accueil rouvre les règles du bon modèle et ses ensembles en préparation", async ({
  page,
}) => {
  const key = "clause-guide:contrat-prestation";
  await seedInput(page, key, {
    form: {
      revision: 0,
      required: [],
      incompatible: [],
      sets: [{ id: randomUUID(), name: "Dossier pilote", selections: [] }],
    },
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: /^Reprendre · Règles du clausier/ })
    .click();
  const form = page.getByRole("dialog", { name: "Guide du clausier" });
  await expect(form.getByLabel("Nom de l’ensemble 1")).toHaveValue(
    "Dossier pilote",
  );
  const settings = await page.request.get(
    "/api/clause-guides/contrat-prestation",
    { headers },
  );
  expect((await settings.json()).guide.sets).toEqual([]);
});

test("L’accueil rouvre les propositions dans leur document et conserve le texte à vérifier", async ({
  page,
}) => {
  const id = randomUUID();
  const saved = await page.request.post("/api/drafts", {
    headers,
    data: {
      id,
      title: "Accord à reprendre",
      matterId: "",
      html: "<p>Formulation remplacée par un collègue.</p>",
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await seedInput(page, "passages:" + id, {
    instruction: "Préciser le jalon du projet",
    selection: [],
    pending: [
      {
        index: 0,
        text: "Ancienne formulation",
        before: "Ancienne formulation",
        offset: 0,
        after: "Proposition à relire",
      },
    ],
  });
  await page.addInitScript(() =>
    localStorage.setItem("pt.editor.assistantHidden", "true"),
  );
  const requests: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/api/chat"))
      requests.push(req.url());
  });
  await page.goto("/app");
  await page
    .getByRole("button", { name: /^Reprendre · Passages à revoir/ })
    .click();
  const review = page.getByRole("dialog", {
    name: "Vérifier les modifications",
  });
  await expect(
    review.getByText("Ancienne formulation", { exact: true }),
  ).toBeVisible();
  await expect(review.getByLabel("Après · § 1")).toHaveValue(
    "Proposition à relire",
  );
  await expect(review.getByRole("button", { name: "Accepter" })).toBeDisabled();
  expect(requests).toEqual([]);
});
