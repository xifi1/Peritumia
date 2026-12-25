import { cabinetTest as test, expect, type Page } from "./fixtures";
import type { Dashboard } from "../../shared/practice-dashboard";
import { contractToday } from "../../shared/signed-contracts";

function dashboard(): Dashboard {
  const now = new Date();
  const inTenDays = new Date(now);
  inTenDays.setDate(now.getDate() + 10);
  const matter = {
    id: "m1",
    title: "Affaire Orme",
    lastActivity: "2020-01-02T12:00:00Z",
    minutes: 65,
    budget: 12000,
    spent: 15000,
    missing: false,
    alert: "Budget dépassé",
  };
  const action = {
    matterId: "m1",
    assigneeId: "a1",
    assigneeName: "Camille",
    dueDate: "2020-01-03",
  };
  return {
    members: [{ id: "a1", name: "Camille" }],
    matters: [
      matter,
      {
        ...matter,
        id: "m2",
        title: "Dossier Cèdre",
        lastActivity: now.toISOString(),
        spent: 2000,
        alert: "",
      },
    ],
    actions: [
      { ...action, id: "d1", title: "Audience", kind: "deadline" },
      {
        ...action,
        id: "o1",
        kind: "obligation",
        contractId: "c1",
        title: "Remise du rapport",
      },
      {
        ...action,
        id: "d2",
        matterId: "m2",
        title: "Vérifier la convention",
        kind: "deadline",
        assigneeId: "",
        assigneeName: "À attribuer",
        dueDate: contractToday(inTenDays),
      },
    ],
  };
}

async function open(page: Page) {
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Pilotage", exact: true })
    .press("Enter");
  const panel = page.locator(".practice");
  await expect(
    panel.getByRole("navigation", { name: "Vues du pilotage" }),
  ).toBeVisible();
  return panel;
}

test("Pilotage · chaque vue annonce le nombre de dossiers distincts après filtrage", async ({
  page,
}) => {
  const json = dashboard();
  await page.route("**/api/practice-dashboard", (r) => r.fulfill({ json }));
  const panel = await open(page);
  const count = panel.locator(".practice-tools [aria-live]");
  const rows = panel.locator("tbody tr");
  const view = (name: RegExp) => panel.getByRole("button", { name });
  await expect(rows).toHaveCount(3);
  await expect(count).toHaveText("2 dossiers affichés");
  await view(/^Camille/).press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(count).toHaveText("1 dossier affiché");
  await expect(view(/^Charge de travail/)).toHaveText("Charge de travail 2");
  await page.setViewportSize({ width: 320, height: 844 });
  await panel.getByLabel("Collaborateur", { exact: true }).selectOption("");
  await expect(rows).toHaveCount(1);
  await expect(view(/^Charge de travail/)).toHaveText("Charge de travail 1");
  await view(/^Délais critiques/).press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(count).toHaveText("1 dossier affiché");
  await panel.getByLabel("Horizon des échéances").selectOption("14");
  await expect(count).toHaveText("2 dossiers affichés");
  await view(/^Contrats/).press("Enter");
  await expect(count).toHaveText("1 dossier affiché");
  await view(/^Visas en attente/).press("Enter");
  await expect(count).toHaveText("0 dossier affiché");
  await view(/^Sans activité/).press("Enter");
  await expect(count).toHaveText("1 dossier affiché");
  await view(/^Temps et budgets/).press("Enter");
  await expect(count).toHaveText("2 dossiers affichés");
  await panel.getByRole("checkbox").check();
  await expect(count).toHaveText("1 dossier affiché");
  const query = panel.getByLabel("Filtrer par dossier");
  await query.fill("cedre");
  await expect(count).toHaveText("0 dossier affiché");
  await view(/^Effacer la recherche/).press("Enter");
  await expect(query).toBeFocused();
  await expect(count).toHaveText("1 dossier affiché");
});

test("Pilotage · actualiser signale la lecture, préserve le filtre et respecte le déplacement du clavier", async ({
  page,
}) => {
  const json = dashboard();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let wait = false;
  let failure = false;
  await page.route("**/api/practice-dashboard", async (route) => {
    if (wait) await pending;
    await route.fulfill(
      failure
        ? { status: 503, json: { error: "Pilotage indisponible" } }
        : { json },
    );
  });
  const panel = await open(page);
  const refresh = panel.getByRole("button", { name: "Actualiser" });
  const query = panel.getByLabel("Filtrer par dossier");
  await query.fill("Orme");
  wait = true;
  try {
    await refresh.press("Enter");
    await expect(refresh).toBeFocused();
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    await expect(refresh).toBeDisabled();
    await expect(panel.getByText("Actualisation du pilotage…")).toBeVisible();
    await query.focus();
  } finally {
    release();
  }
  await expect(panel.getByText("Pilotage actualisé.")).toBeVisible();
  await expect(query).toBeFocused();
  failure = true;
  await refresh.press("Enter");
  await expect(panel.getByRole("alert")).toBeFocused();
  await expect(panel.getByRole("table")).toHaveCount(0);
  failure = false;
  await refresh.press("Enter");
  await expect(query).toHaveValue("Orme");
  await expect(refresh).toBeFocused();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(panel.getByText("Pilotage actualisé.")).toBeVisible();
});
