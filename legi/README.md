# LEGI — base de données de droit français

Ce dossier contient une base de données de droit français au format XML, issue du
corpus LEGI. Les identifiants et métadonnées d'origine sont conservés dans les
fichiers : articles, textes, versions et structures, ainsi que l'arborescence ELI.

Les fichiers XML originaux sont suivis directement dans Git, sans compression ni
conversion. Les fichiers de métadonnées macOS `.DS_Store` sont exclus.

Cet import comprend 2 557 045 fichiers XML, pour 9 511 095 449 octets de données
originales (environ 9,51 Go).

## Organisation

- `global/code_et_TNC_en_vigueur/` : codes et textes non codifiés en vigueur dans
  cet export.
- `global/code_et_TNC_non_vigueur/` : codes et textes non codifiés hors vigueur
  dans cet export.
- `global/eli/` : arborescence des identifiants ELI.

La date d’export communiquée est le 13 juillet 2025 (`2025-07-13`). Les dates et
états juridiques doivent être lus dans les métadonnées de chaque version ; le
contenu n'est pas synchronisé automatiquement avec Légifrance.

Ce corpus est utilisé par la bibliothèque LEGI locale de Peritumia, en complément
d’Openlegi. `npm run legi:import` construit un index de recherche distinct dans
`.data/legi.sqlite` : consultation, filtres temporels, citations et outils IA.
Les XML originaux ne sont pas modifiés. Vite ne les surveille pas et ne les sert
pas par HTTP ; les envois Vercel et le contexte de construction Docker les
excluent. Voir la section « Bibliothèque LEGI locale » du README principal pour
l’import, les limites et le montage de l’index dans Docker.

L'import XML du commit `0e0e0cabd9d1d407df973aff9263f7d31479df7c` a été vérifié
fichier par fichier et soumis à un contrôle Gitleaks complet, sans secret détecté.
Pour éviter de rescanner 9,51 Go à chaque exécution de CI, `.gitleaks.toml` exempte
uniquement les fichiers `legi/global/*.xml` de ce commit immuable (sous-dossiers
compris). Le code applicatif et toute modification XML ultérieure restent
contrôlés avec les règles Gitleaks par défaut.

## Source et réutilisation

La Direction de l’information légale et administrative (DILA) publie le jeu
« LEGI : Codes, lois et règlements consolidés » sous Licence Ouverte.
Pour citer la copie incluse ici, indiquez la DILA et la date d’export
communiquée, le 13 juillet 2025. Les métadonnées d’origine sont conservées.
[Fiche officielle du jeu et conditions de réutilisation](https://www.data.gouv.fr/datasets/legi-codes-lois-et-reglements-consolides)
