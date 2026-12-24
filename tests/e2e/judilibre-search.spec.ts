import { randomUUID } from "node:crypto";
import { cabinetTest as test, expect, type Page } from "./fixtures";
import type {
  JudilibreStatus,
  JudilibreHit,
  JudilibreQuery,
} from "../../shared/judilibre";
import { judilibreExcerptLimit } from "../../shared/chat-review";

const unconfigured: JudilibreStatus = {
  configured: false,
  environment: "sandbox",
  mode: "key",
};
const configured: JudilibreStatus = {
  configured: true,
  environment: "production",
  mode: "key",
};
const firstLine = "Le contrat de travail contient une clause de mobilité.";
const decisionText =
  firstLine +
  "\n\nMotifs de la décision fictive.\n" +
  "Texte réservé à cette simulation. ".repeat(1300);

function hit(index: number): JudilibreHit {
  const id = index.toString(16).padStart(24, "0");
  const number = "24-00." + String(index).padStart(3, "0");
  return {
    id,
    number,
    environment: "production",
    date: "2026-03-15",
    ecli: "ECLI:FR:TEST:2026:" + index,
    title: "Cour de cassation, chambre sociale, 15/03/2026, n° " + number,
    jurisdiction: "Cour de cassation",
    chamber: "Chambre sociale",
    solution: "Rejet",
    url: "https://www.courdecassation.fr/decision/" + id,
    snippet: "Extrait fictif sur la clause de mobilité.",
  };
}

async function intercept(page: Page, initial: JudilibreStatus) {
  let status = initial;
  const calls: { path: string; payload?: unknown }[] = [];
  const searches: JudilibreQuery[] = [];
  let environment: JudilibreStatus["environment"] = "production";
  await page.route("**/api/judilibre/**", async (route) => {
    const request = route.request();
    const path =
      request.method() +
      " " +
      new URL(request.url()).pathname.slice("/api/judilibre".length);
    const payload = request.postData() ? request.postDataJSON() : undefined;
    calls.push({ path, payload });
    if (path === "GET /status") return route.fulfill({ json: status });
    if (path === "POST /settings") {
      status = {
        configured: true,
        environment: payload.environment,
        mode: payload.mode,
      };
      return route.fulfill({ json: status });
    }
    if (path === "DELETE /settings") {
      status = unconfigured;
      return route.fulfill({ json: status });
    }
    if (path === "POST /test") return route.fulfill({ json: { ok: true } });
    if (path === "POST /search") {
      searches.push(payload);
      if (payload.query === "panne")
        return route.fulfill({
          status: 503,
          json: { error: "Judilibre est temporairement indisponible." },
        });
      const empty = payload.query === "introuvable";
      const results = empty
        ? []
        : payload.page === 0
          ? Array.from({ length: 10 }, (_, i) => hit(i + 1))
          : [hit(11)];
      return route.fulfill({
        json: {
          results,
          total: empty ? 0 : 11,
          page: payload.page,
          pageSize: 10,
          hasMore: !empty && payload.page === 0,
        },
      });
    }
    if (path === "GET /decisions/" + hit(11).id)
      return route.fulfill({
        json: {
          ...hit(11),
          environment,
          text: decisionText,
          sourceToken: randomUUID(),
        },
      });
    return route.fulfill({
      status: 404,
      json: { error: "Requête de simulation inconnue." },
    });
  });
  return {
    calls,
    searches,
    rotate: () => {
      environment = "sandbox";
    },
  };
}

async function open(page: Page) {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Sources juridiques", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Source documentaire" })
    .getByRole("button", { name: "Judilibre", exact: true })
    .click();
  return page.getByRole("region", { name: "Jurisprudence Judilibre" });
}

test("Configurer Judilibre par clé puis OAuth, tester à la demande et supprimer la connexion", async ({
  page,
}) => {
  const { calls } = await intercept(page, unconfigured);
  const search = await open(page);
  await search.getByRole("button", { name: "Paramètres Judilibre" }).click();
  const panel = page.getByRole("region", { name: "Connexion Judilibre" });
  await expect(
    panel.getByText("Aucun accès Judilibre enregistré"),
  ).toBeVisible();
  await panel.getByLabel("Environnement PISTE").selectOption("production");
  const key = panel.getByLabel("Clé d’API PISTE (KeyId)", { exact: true });
  await expect(key).toHaveAttribute("type", "password");
  await key.fill("identifiant-fictif-1");
  await panel
    .getByRole("button", { name: "Enregistrer l’accès Judilibre" })
    .click();
  await expect(
    panel.getByText("Accès Judilibre enregistré", { exact: true }),
  ).toBeVisible();
  await expect(key).toHaveValue("");
  expect(calls.filter((c) => c.path === "POST /settings")).toEqual([
    {
      path: "POST /settings",
      payload: {
        environment: "production",
        mode: "key",
        keyId: "identifiant-fictif-1",
      },
    },
  ]);
  expect(calls.some((c) => c.path === "POST /test")).toBe(false);
  await panel
    .getByRole("button", { name: "Tester la connexion enregistrée" })
    .click();
  await expect(panel.getByRole("status")).toContainText("fonctionne");
  await panel.getByLabel("Authentification PISTE").selectOption("oauth");
  await panel
    .getByLabel("Identifiant client (Client ID)")
    .fill("client-fictif");
  const secret = panel.getByLabel("Secret client (Client Secret)");
  await secret.fill("secret-de-simulation");
  await panel
    .getByRole("button", { name: "Remplacer l’accès Judilibre" })
    .click();
  await expect(secret).toHaveValue("");
  expect(
    calls.filter((c) => c.path === "POST /settings").at(-1)?.payload,
  ).toEqual({
    environment: "production",
    mode: "oauth",
    clientId: "client-fictif",
    clientSecret: "secret-de-simulation",
  });
  await expect(panel).not.toContainText("secret-de-simulation");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await panel
    .getByRole("button", { name: "Supprimer la connexion Judilibre" })
    .click();
  const cancel = panel.getByRole("button", { name: "Annuler" });
  await expect(cancel).toBeFocused();
  await cancel.press("Enter");
  await expect(
    panel.getByRole("button", { name: "Supprimer la connexion Judilibre" }),
  ).toBeFocused();
  expect(calls.some((c) => c.path === "DELETE /settings")).toBe(false);
  await panel
    .getByRole("button", { name: "Supprimer la connexion Judilibre" })
    .click();
  await panel.getByRole("button", { name: "Confirmer la suppression" }).click();
  await expect(
    panel.getByText("Aucun accès Judilibre enregistré"),
  ).toBeVisible();
});

test("Judilibre · le clavier suit la réinitialisation, l’annulation et les erreurs", async ({
  page,
}) => {
  await intercept(page, configured);
  const pane = await open(page);
  await page.setViewportSize({ width: 320, height: 800 });
  const query = pane.getByLabel("Recherche Judilibre");
  await query.fill("mobilité");
  await pane.getByRole("button", { name: "Réinitialiser" }).press("Enter");
  await expect(query).toBeFocused();
  await expect(query).toHaveValue("");
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/judilibre/search", async (route) => {
    if (route.request().postDataJSON().query === "attente") await delayed;
    await route.fulfill({
      status: 503,
      json: { error: "Judilibre temporairement indisponible." },
    });
  });
  try {
    await query.fill("attente");
    await query.press("Enter");
    await pane
      .getByRole("button", { name: "Annuler", exact: true })
      .press("Enter");
    await expect(query).toBeFocused();
  } finally {
    release();
  }
  await query.fill("autre");
  await query.press("Enter");
  await expect(pane.getByRole("alert")).toBeFocused();
  await expect(pane.getByRole("alert")).toBeInViewport();
  await expect(query).toHaveValue("autre");
});

test("Filtrer et paginer Judilibre, consulter la source, sélectionner un extrait sans lancer de requête IA", async ({
  page,
}) => {
  const { searches, rotate } = await intercept(page, configured);
  const search = await open(page);
  const submit = search.getByRole("button", {
    name: "Rechercher",
    exact: true,
  });
  await search.getByLabel("Recherche Judilibre").fill("clause de mobilité");
  await search.getByRole("combobox", { name: "Chambre" }).selectOption("soc");
  await search
    .getByRole("combobox", { name: "Solution" })
    .selectOption("rejet");
  await search.getByLabel("Décisions du", { exact: true }).fill("2026-01-01");
  await search.getByLabel("Au", { exact: true }).fill("2025-01-01");
  await expect(submit).toBeDisabled();
  await expect(search.getByRole("alert")).toContainText("date de début");
  expect(searches).toHaveLength(0);
  await search.getByLabel("Au", { exact: true }).fill("2026-12-31");
  await search.getByLabel("Tri des décisions").selectOption("desc");
  await submit.click();
  await expect(search.getByRole("article")).toHaveCount(10);
  const criteria = {
    query: "clause de mobilité",
    jurisdiction: "cc",
    chamber: "soc",
    solution: "rejet",
    dateStart: "2026-01-01",
    dateEnd: "2026-12-31",
    sort: "date",
    order: "desc",
    pageSize: 10,
  };
  expect(searches[0]).toEqual({ ...criteria, page: 0 });
  await search.getByRole("button", { name: "Suivante" }).first().click();
  await expect(search.getByRole("article")).toHaveCount(1);
  expect(searches[1]).toEqual({ ...criteria, page: 1 });
  await expect(
    search.getByRole("link", { name: "Source officielle" }),
  ).toHaveAttribute("href", hit(11).url);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await search.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await search.getByRole("button", { name: "Lire la décision" }).click();
  const dialog = page.getByRole("dialog", { name: "Décision Judilibre" });
  const body = dialog.getByLabel("Texte intégral de la décision");
  expect(decisionText.length).toBeGreaterThan(judilibreExcerptLimit);
  await expect(body).toHaveValue(decisionText);
  await expect(
    dialog.getByRole("button", { name: "Utiliser comme source IA" }),
  ).toBeDisabled();
  expect(await dialog.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await body.evaluate((node: HTMLTextAreaElement, length) => {
    node.focus();
    node.setSelectionRange(0, length);
  }, firstLine.length);
  await expect(dialog.getByRole("status")).toContainText(
    firstLine.length + " caractères",
  );
  await dialog
    .getByRole("button", { name: "Utiliser l’extrait comme source IA" })
    .click();
  const chips = page.getByRole("group", {
    name: "Décisions Judilibre sélectionnées",
  });
  await expect(chips).toContainText(hit(11).number);
  await expect(
    page.getByRole("button", { name: /Continuer avec l’assistant/ }),
  ).toBeVisible();
  await chips.getByRole("button", { name: /Retirer/ }).click();
  await expect(chips).toHaveCount(0);
  rotate();
  await search.getByRole("button", { name: "Lire la décision" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "environnement Judilibre a changé",
  );
  await expect(body).toHaveCount(0);
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await search.getByRole("button", { name: "Réinitialiser" }).click();
  await expect(search.getByRole("article")).toHaveCount(0);
  await search.getByLabel("Recherche Judilibre").fill("introuvable");
  await submit.click();
  await expect(search.getByText("Aucune décision trouvée")).toBeVisible();
  await search.getByLabel("Recherche Judilibre").fill("panne");
  await submit.click();
  await expect(search.getByRole("alert")).toContainText(
    "temporairement indisponible",
  );
});
