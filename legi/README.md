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

La date d'export n'est pas documentée dans les fichiers fournis. Les dates et
états juridiques doivent être lus dans les métadonnées de chaque version ; le
contenu n'est pas synchronisé automatiquement avec Légifrance.

Ce corpus est conservé comme données de référence. Il n'est pas encore importé
dans la base applicative ni utilisé par la recherche Openlegi. Vite ne le
surveille pas et ne le sert pas par HTTP ; les envois Vercel et le contexte de
construction Docker l'excluent.

L'import XML du commit `0e0e0cabd9d1d407df973aff9263f7d31479df7c` a été vérifié
fichier par fichier et soumis à un contrôle Gitleaks complet, sans secret détecté.
Pour éviter de rescanner 9,51 Go à chaque exécution de CI, `.gitleaks.toml` exempte
uniquement les fichiers `legi/global/*.xml` de ce commit immuable (sous-dossiers
compris). Le code applicatif et toute modification XML ultérieure restent
contrôlés avec les règles Gitleaks par défaut.

La licence AGPL-3.0-only du code original de Peritumia ne constitue pas une
relicence de ces données tierces. Les métadonnées et mentions d'origine restent
conservées.
