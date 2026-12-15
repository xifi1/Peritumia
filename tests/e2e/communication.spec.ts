import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import mammoth from "mammoth";
import { cabinetTest as test, expect } from "./fixtures";
import { openMatterSection } from "./matter-navigation";
import type { Piece } from "../../src/types";

test("Revoir deux pages sans conserver les chemins et communiquer uniquement la facture", async ({
  page,
  request,
}, info) => {
  const headers = { "x-peritumia-client": "local" };
  const title = "Reprise de pièces confidentielles";
  const { id } = await (
    await request.post("/api/matters", {
      headers,
      data: { title, client: "Client fictif", area: "Civil" },
    })
  ).json();
  const root = info.outputPath("Affaire privée");
  await mkdir(join(root, "A"), { recursive: true });
  await mkdir(join(root, "B"));
  await writeFile(
    join(root, "A", "Consultation.txt"),
    "Consultation du cabinet",
  );
  await writeFile(
    join(root, "A", "Lettre officielle.txt"),
    "Échange confidentiel entre confrères",
  );
  for (let i = 1; i <= 29; i++)
    await writeFile(join(root, "A", "autre-" + i + ".csv"), "exclu");
  await writeFile(join(root, "B", "Secret-client.txt"), "Facture de juillet");
  await page.goto("/app");
  await page.getByRole("button", { name: "Mes dossiers", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await openMatterSection(page, "pieces");
  await page.getByRole("button", { name: "Importer une arborescence" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Importer une arborescence",
  });
  await dialog.getByLabel("Répertoire à importer").setInputFiles(root);
  await expect(dialog.getByText(/Page 1 sur 2/)).toBeVisible();
  await dialog
    .getByLabel("Filtrer par répertoire")
    .selectOption("Affaire privée/B");
  await dialog
    .getByRole("button", { name: /Vérifier la sélection \(3\)/ })
    .click();
  for (const name of [
    "Consultation.txt",
    "Lettre officielle.txt",
    "Secret-client.txt",
  ])
    await expect(
      dialog.getByRole("checkbox", { name: new RegExp(name) }),
    ).toBeChecked();
  await expect(
    dialog.getByLabel(/Conserver les chemins relatifs/),
  ).not.toBeChecked();
  await dialog
    .getByRole("button", { name: /Importer la sélection \(3\)/ })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "Import terminé · 3 ajout(s)",
    { timeout: 25000 },
  );
  await dialog
    .getByRole("button", { name: "Fermer", exact: true })
    .last()
    .click();
  const pieces: Piece[] = (
    await (await request.get("/api/state", { headers })).json()
  ).pieces.filter((p: Piece) => p.matterId === id);
  expect(pieces).toHaveLength(3);
  expect(
    pieces.every(
      (p) => p.communicationLabel === null && !p.folderImport?.sourcePath,
    ),
  ).toBe(true);
  const register = page.getByRole("button", {
    name: "Exporter le bordereau Word",
  });
  await expect(register).toBeDisabled();
  const number = pieces.find((p) => p.name === "Secret-client.txt")!.number;
  await page
    .getByRole("button", {
      name: "Modifier la pièce n° " + number,
      exact: true,
    })
    .click();
  const edit = page.getByRole("dialog", { name: /Modifier la pièce/ });
  await edit.getByLabel("Communication de la pièce").selectOption("public");
  await edit
    .getByLabel("Intitulé pour la communication")
    .fill("Facture de juillet");
  await edit.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(edit).toHaveCount(0);
  await register.click();
  const project = page.getByRole("dialog", { name: "Projet de bordereau" });
  await expect(project.getByRole("checkbox")).toHaveCount(1);
  await project.getByRole("checkbox", { name: /Facture de juillet/ }).check();
  const downloaded = page.waitForEvent("download");
  await project.getByRole("button", { name: /Télécharger le projet/ }).click();
  const word = await mammoth.extractRawText({
    buffer: await readFile(await (await downloaded).path()),
  });
  expect(word.value).toContain("Facture de juillet");
  expect(word.value).not.toMatch(
    /Affaire privée|Secret-client|Lettre officielle|Consultation/,
  );
  const available = await (
    await request.get("/api/matters/" + id + "/delivery", { headers })
  ).json();
  expect(
    available.sources.map((s: { exportName: string }) => s.exportName),
  ).toEqual(["Facture de juillet.txt"]);
});
