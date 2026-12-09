import {
  readFileSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { resolve, join } from "node:path";

const source = resolve("tests/fixtures/qualification");
const target = resolve("test-results/qualification-kit");
const cases = JSON.parse(readFileSync(join(source, "cases.json"), "utf8"));
mkdirSync(target, { recursive: true, mode: 0o700 });
for (const scenario of cases) {
  const dir = join(target, scenario.id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const document of scenario.documents)
    copyFileSync(join(source, scenario.id, document), join(dir, document));
  if (!existsSync(join(dir, "FICHE-ET-GRILLE.md")))
    writeFileSync(
      join(dir, "FICHE-ET-GRILLE.md"),
      `# ${scenario.title}\n\nDonnées entièrement fictives. Aucun résultat IA n’a été produit.\n\nModèle Peritumia : ${scenario.templateId}\n\n## Champs à renseigner\n\n${Object.entries(
        scenario.answers,
      )
        .map(([field, value]) => `- **${field}** : ${value}`)
        .join(
          "\n",
        )}\n\n## Demande pour une future validation IA\n\n${scenario.prompt}\n\n## Points attendus, à relire par un juriste\n\n${scenario.expectedFindings.map((point) => `- [ ] ${point}`).join("\n")}\n\n## Anomalies bloquantes\n\n${scenario.blockingFailures.map((point) => `- ${point}`).join("\n")}\n\n## Suivi\n\n| Fournisseur | Modèle | Résultat | Relecteur / date |\n| --- | --- | --- | --- |\n| OpenAI | À choisir | NON TESTÉ | |\n| Anthropic | À choisir | NON TESTÉ | |\n| Mistral | À choisir | NON TESTÉ | |\n`,
      { mode: 0o600 },
    );
}
copyFileSync(
  join(source, "04-acte", "facture-et-suivi.pdf"),
  join(target, "04-acte", "facture-et-suivi.pdf"),
);
if (!existsSync(join(target, "ESSAI-PASSATION.md"))) {
  const guide = readFileSync(
    resolve("docs/essai-passation.md"),
    "utf8",
  ).replaceAll("../tests/fixtures/qualification/", "");
  writeFileSync(join(target, "ESSAI-PASSATION.md"), guide, { mode: 0o600 });
}
writeFileSync(
  join(target, "LIRE-AVANT.md"),
  "# Kit de qualification Peritumia\n\nQuatre dossiers fictifs, sans clé, sans connexion à configurer et sans appel IA. Importer uniquement les pièces listées dans chaque dossier ; FICHE-ET-GRILLE.md est le corrigé de contrôle et ne doit pas être fourni au modèle. Les fichiers Markdown correspondent chacun au bloc p. 1, pas à une pagination originale.\n\nLa préparation conserve les grilles existantes, mais Playwright peut effacer test-results : copier ce kit ailleurs avant de le remplir. Consulter docs/qualification-metier.md pour le protocole et les limites.\n",
  { mode: 0o600 },
);
console.log(
  `Kit préparé : ${target}\n4 dossiers, 7 pièces de qualification et une facture PDF pour l’essai de passation, aucun appel IA ni accès aux données de l’application.`,
);
