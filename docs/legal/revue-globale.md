# Peritumia · Revue globale de conformité

**France et Union européenne · 15 décembre 2026 · Sources 0.1.0-beta.11**

**Décision proposée — poursuivre les essais sur données fictives.** Les contrôles techniques corrigés limitent les risques de divulgation et d’erreur. L’autorisation d’utiliser de vrais dossiers dépend des pratiques du cabinet, du déploiement et des prestataires. Les nouveaux encaissements d’honoraires et provisions restent réservés au cabinet d’essai. Aucune certification fiscale, qualification de signature ou homologation de sécurité n’est revendiquée.

La référence de départ est l’archive locale de la première [révision de la bêta 11](suivi-beta11.md), empreinte SHA-256 `570f8e9aaf5abdf7887b21da41fef884e6646ec509041f6643d894e24e0cabf7`. La présente révision conserve le même numéro et possède sa propre empreinte. Les [constats initiaux](revue-beta11.md) concernent la construction antérieure. La vitrine est revue dans sa version compilée localement.

## Ce qui change pour un cabinet existant

1. **Avant mise à niveau**, tester une sauvegarde sur une copie isolée et recenser les accès externes encore nécessaires. Éviter de restaurer un ancien état en ligne avant d’avoir réappliqué les retraits d’accès.
2. **Après mise à niveau**, vérifier les émetteurs et les destinataires. Les liens de dépôt simples sans émetteur habilité sont révoqués. Les invitations sans administrateur émetteur valide sont supprimées. Reprendre les accords de premier contact incertains après une discussion privée ou limités à un rapprochement. Recréer uniquement les accès encore justifiés.
3. **Avant nouvelle collecte**, vérifier la notice de chaque espace, y compris individuel. Un administrateur peut compléter finalités, bases, destinataires, transferts et droits dans **Compte & équipe**. La notice s’affiche avant les champs. Conserver la version remise et compléter séparément les informations manquantes. La configuration reste facultative pour les essais.
4. **Après un incident**, révoquer dans le bon espace, vérifier le résultat puis traiter séparément les comptes, délégations chez les tiers, accès aux postes, veilles, sauvegardes et copies téléchargées. La reprise de l’IA ne réactive pas les liens. Documenter les faits et évaluer les notifications selon les risques. [CNIL, violations de données](https://www.cnil.fr/fr/violations-de-donnees-personnelles-les-regles-suivre)

## Écarts reproduits ou relevés dans le code

| Risque et effet possible | Correction dans cette construction | Vérification |
| --- | --- | --- |
| Le bouton d’incident oubliait les questionnaires avant ouverture. Des brouillons expirés subsistaient et une ancienne invitation pouvait survivre à la rétrogradation de l’administrateur. | La révocation couvre les liens du premier contact dans le bon espace. Les brouillons expirés et invitations échues sont purgés au démarrage puis toutes les minutes. Les réponses déjà envoyées sont conservées. | [Cycle de vie de deux espaces](../../tests/privacy-lifecycle.test.ts) et [migration de comptes](../../tests/server-accounts.test.ts) |
| Un contrôle antérieur des parties ou le libellé d’un rapprochement devenu privé pouvait encore être utilisé. | Les décisions anciennes sont séparées des décisions valides. Une discussion privée suspend les accords concernés et ferme les questionnaires associés. Le libellé d’une source inaccessible est occulté. | [Conflits](../../tests/intake.test.ts) et [parcours de premier contact](../../tests/e2e/cabinet-flows.spec.ts) |
| La notice se limitait aux dépôts d’un cabinet et apparaissait après les champs du portail. | Notice commune configurable dans les espaces individuels et d’équipe, avant saisie. Information sur l’accès avant le code et sur les traitements du compte à la connexion. | [Dépôt mobile](../../tests/e2e/client-deposits.spec.ts) et [portail](../../src/ClientPortalPage.tsx) |
| Un lien de dépôt simple pouvait survivre à un changement de droits ou à une clôture. Une relance groupée pouvait viser plusieurs destinataires. | Habilitations et droit d’export revérifiés. Révocation à la clôture ou au changement de règles du dossier. Séparation des relances. Le bilan signale les dépôts arrivés entre sa préparation et sa validation. | [Liens](../../tests/client-deposits.test.ts), [relances](../../tests/client-followup.test.ts), [clôture](../../tests/matter-closure.test.ts) |
| Le nom obligatoire à masquer pouvait rester lisible avec des accents ou séparateurs différents. Un modèle Ollama explicitement distant pouvait être sélectionné derrière une adresse locale. | Contrôle du texte final avant envoi côté navigateur et serveur. Les formes détectées nécessitent une correction humaine. Refus des identifiants cloud explicites dans un dossier imposant le local. Renforcement du masquage de coordonnées dans les extraits réutilisables. | [Politique et pseudonymes](../../tests/policy-procedures.test.ts), [aperçu](../../tests/e2e/workflows.spec.ts) et [mémoire](../../tests/workshop.test.ts) |
| Une veille pouvait repartir après un retrait puis un retour des droits. Une reconnexion Openlegi pouvait intervenir pendant une recherche. | Suspension des veilles concernées et réévaluation de la connexion avant retransmission. Indication des données envoyées par recherche, IMAP, Graph et abonnement agenda. | [Veilles](../../tests/research.test.ts), [reconnexion](../../tests/mcp.test.ts), [connecteurs](../../tests/agents-connections.test.ts) |
| Le rapprochement de la preuve détachée, de la version et du PDF était incomplet. Certains accès contractuels au PDF ne suivaient pas les mêmes restrictions. | Comparaison du contenu effectivement partagé, de la demande, de la preuve et de la réception enregistrée. Les accès au PDF suivent les droits d’export. Signaler séparément l’absence de vérification des signatures sur les PDF importés. | [Signature](../../tests/signatures.test.ts) et [contrats](../../tests/signed-contracts.test.ts) |
| Une date future pouvait être consignée comme un paiement reçu. Une correction après paiement de l’aide juridictionnelle pouvait être mal représentée. | Contrôle des dates du suivi d’exécution et de l’aide juridictionnelle, conservation des corrections d’attestation. Clarification des rappels calendaires. | [Exécution](../../tests/litigation.test.ts) et [aide juridictionnelle](../../tests/matter-practice.test.ts) |
| Une page publique pouvait transmettre son chemin de provenance à une autre page du même site. La présentation de la préfacturation omettait la restriction de la bêta. | Politique de provenance restrictive au rendu public et dans la configuration Vercel. Filtrage explicite des propriétés de la vue. Notice et catalogue mis à jour. | [Mesure d’audience](../../tests/site/analytics-consent.spec.ts) et [pages légales](../../tests/site/public-site.spec.ts) |

## Couverture fonctionnelle

La grille suit les 75 fiches du [catalogue](../../src/featureCatalog.ts) dans leur ordre d’affichage. La mention **Corrigé** identifie un parcours modifié dans cette révision. La dernière colonne renvoie à une suite technique associée. La colonne centrale inclut aussi les contrôles humains à effectuer, que ces tests ne peuvent pas prouver. Les [douze parcours propres à la bêta 11](suivi-beta11.md) recoupent certaines fiches. Ils incluent aussi les relais, l’analyse des jugements, le cabinet fictif et les commandes rapides.

### Dossiers et premiers contacts

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 1. Ouverture depuis un document | Vérifier identité, dates et source avant création. L’extraction reste une proposition. | [workspace-beta4](../../tests/workspace-beta4.test.ts) |
| 2. Recherche dans tout l’espace | Tester la même recherche après retrait des droits. Vérifier aussi les journaux du proxy. | [access-store](../../tests/access-store.test.ts) |
| 3. Recherche sémantique locale | Relire le passage original. Une proximité sémantique ne prouve aucun fait. | [case-analysis](../../tests/case-analysis.test.ts) |
| 4. Synthèse et graphe des faits | Distinguer source, contradiction et inférence. Contrôler les homonymes. | [case-analysis](../../tests/case-analysis.test.ts) |
| 5. Contre-arguments et avocat adverse | Reprendre les objections et vérifier les pièces accessibles avant usage. | [contentieux-beta3](../../tests/contentieux-beta3.test.ts) |
| 6. Premiers contacts et conflits d’intérêts | Corrigé. Un rapprochement isolé ne vaut plus décision globale. Recontrôler après une alerte privée. | [intake](../../tests/intake.test.ts) |
| 7. Questionnaires clients conditionnels | Corrigé. Vérifier la notice avant saisie, le retrait du lien et la purge du brouillon expiré. | [privacy-lifecycle](../../tests/privacy-lifecycle.test.ts) |
| 8. Fiches entreprises et veille BODACC | Limiter les recherches externes au nécessaire. Vérifier le SIREN, le bulletin et la date. | [bodacc](../../tests/bodacc.test.ts) |
| 9. Actes et comptes du RNE | Vérifier le document source et les droits de réutilisation avant import ou rediffusion. | [inpi](../../tests/inpi.test.ts) |
| 10. Fiche du premier rendez-vous | Limiter la collecte avant mandat et consigner la portée de l’intervention. | [matter-practice](../../tests/matter-practice.test.ts) |
| 11. Procédures du cabinet | Revoir l’auteur, la règle choisie et la version de la procédure. | [policy-procedures](../../tests/policy-procedures.test.ts) |
| 12. Déclenchement de procédures | Vérifier le déclencheur et l’absence de double exécution. Confirmer tout acte externe séparément. | [policy-procedures](../../tests/policy-procedures.test.ts) |
| 13. Agents de suivi programmés | Vérifier le périmètre, le destinataire du rapport et la suspension des tâches sans droits. | [agents-connections](../../tests/agents-connections.test.ts) |
| 14. Travaux du dossier | Isoler les observations confidentielles. Revoir qui accède aux tâches et notes. | [matter-notes](../../tests/matter-notes.test.ts) |
| 15. Réponse aux conclusions adverses | Contrôler la pièce citée, la demande, le contradictoire et les réponses manquantes. | [contentieux-beta3](../../tests/contentieux-beta3.test.ts) |
| 16. Chronologie et passation | Séparer les dates vérifiées des hypothèses et confirmer la passation au destinataire habilité. | [matter-notes](../../tests/matter-notes.test.ts) |
| 17. Faits contestés | Rattacher la contestation à une pièce. Une absence de résultat exige une lecture humaine. | [case-analysis](../../tests/case-analysis.test.ts) |
| 18. Clôture et réouverture | Corrigé. Révoquer les liens, actualiser les dépôts en attente et attribuer les suites. La clôture ne purge pas. | [matter-closure](../../tests/matter-closure.test.ts) |

### Pièces et bordereaux

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 19. Import et reconnaissance de texte | Contrôler pages, langue OCR et qualité avant utilisation. Revoir les modèles déployés. | [documents](../../tests/documents.test.ts) |
| 20. Recherche et bordereau Word | Confronter le projet, les numéros et le libellé aux seules pièces autorisées. | [communication](../../tests/communication.test.ts) |
| 21. Classement des courriels et échanges e-Barreau | Vérifier auteur, destinataire et confidentialité des correspondances. Préserver les originaux. | [eml](../../tests/eml.test.ts) |
| 22. Messagerie IMAP et agenda Outlook | Corrigé. Relire les autorisations IMAP et Graph. Retirer également les autorisations externes. | [agents-connections](../../tests/agents-connections.test.ts) |
| 23. Tamponnage des pièces PDF | Contrôler la position sur toutes les pages. Conserver l’original sans tampon. | [exhibits](../../tests/exhibits.test.ts) |
| 24. Dossier de plaidoirie | Relire les seules copies retenues et les éléments internes avant sortie du lot. | [hearing-bundle](../../tests/hearing-bundle.test.ts) |
| 25. Retour d’audience | Séparer résultat, déclaration et suite à confirmer sur l’acte reçu. | [hearing-report](../../tests/hearing-report.test.ts) |
| 26. Contrôle des pièces citées | Comparer manuellement chaque renvoi ambigu. Distinguer numérotation adverse et interne. | [citations](../../tests/citations.test.ts) |

### Recherche et analyse

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 27. Recherche juridique avec Openlegi | Corrigé. Recontrôler la connexion avant une relance. Nettoyer la requête avant envoi. | [mcp](../../tests/mcp.test.ts) |
| 28. Décisions et veille Judilibre | Limiter les critères et contrôler la décision intégrale, sa date et sa portée. | [judilibre](../../tests/judilibre.test.ts) |
| 29. Jurisprudence sur une sélection Word | Vérifier les termes sélectionnés et le filtre transmis depuis Word. | [context-research](../../tests/context-research.test.ts) |
| 30. BOFiP, EUR-Lex et régulateurs | Vérifier bulletin, CELEX ou requête externe et version à la date des faits. | [research](../../tests/research.test.ts) |
| 31. Tableau de jurisprudence | Vérifier les extraits retenus et les droits de consultation du dossier cible. | [judilibre-sources](../../tests/judilibre-sources.test.ts) |
| 32. Veilles périodiques | Corrigé. Une réattribution ne doit pas relancer silencieusement une veille suspendue. | [research](../../tests/research.test.ts) |
| 33. Contrôle avant visa | Relire les alertes et justifier chaque exception. Identifier la version visée. | [preflight](../../tests/preflight.test.ts) |
| 34. Vérification des références | Distinguer une source retrouvée de son applicabilité au dossier. | [citations](../../tests/citations.test.ts) |
| 35. Bibliothèque LEGI locale | Contrôler date de l’export et texte applicable. Essai sur corpus fictif uniquement. | [legi](../../tests/legi.test.ts) |
| 36. Veille sur les articles cités | Confirmer la différence de version et l’incidence sur le dossier avant mise à jour. | [legi-watch](../../tests/legi-watch.test.ts) |
| 37. Tableau de revue documentaire | Relire les passages écartés et les motifs des dérogations. | [document-review](../../tests/document-review.test.ts) |
| 38. Analyse et comparaison de contrats | Rattacher les écarts aux deux originaux et aux annexes. Vérifier les dates d’effet. | [contract-review](../../tests/contract-review.test.ts) |
| 39. Synthèse de dossier et citations | Comparer chaque fait et citation à la pièce complète, y compris les pages non analysées. | [case-analysis](../../tests/case-analysis.test.ts) |

### Rédaction et relecture

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 40. Préparation d’un premier projet | Relire les champs incomplets et les sources avant usage du projet. | [workflows](../../tests/workflows.test.ts) |
| 41. Éditeur Word intégré | L’instance bureautique reçoit le document complet. Contrôler l’hébergement et les copies techniques. | [office](../../tests/office.test.ts) |
| 42. Révision par passage | Relire les modifications suivies, commentaires et contenus masqués avant remise. | [workshop](../../tests/workshop.test.ts) |
| 43. Historique et comparaison des versions | Vérifier la dernière version, les restaurations et les droits sur l’historique. | [paragraph-diff](../../tests/paragraph-diff.test.ts) |
| 44. Négociation par clause dans Word | Écarter les positions de repli internes de la copie transmise. | [workshop](../../tests/workshop.test.ts) |
| 45. Règles de négociation | Identifier la règle du cabinet et le responsable autorisé à accepter une dérogation. | [clause-guide](../../tests/clause-guide.test.ts) |
| 46. Contrôle de cohérence d’un acte | Vérifier parties, chiffres et renvois sur le texte définitif. | [contract-analysis](../../tests/contract-analysis.test.ts) |
| 47. Visa avant envoi | Contrôler le signataire effectif du visa et les délégations. Refaire le contrôle si le fichier change. | [policy-procedures](../../tests/policy-procedures.test.ts) |
| 48. Relecture des sources | Revenir à la version et au passage effectivement cités avant validation. | [judilibre-sources](../../tests/judilibre-sources.test.ts) |

### Modèles et clausier

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 49. 45 modèles juridiques | Vérifier la forme et les mentions propres à chaque acte. Aucune validation universelle du modèle. | [workflows](../../tests/workflows.test.ts) |
| 50. Modèles et papier à en-tête | Contrôler la portée de la publication et les mentions professionnelles de l’en-tête. | [team-templates](../../tests/team-templates.test.ts) |
| 51. Mémoire du cabinet | Corrigé. Renforcer le masquage des contacts et coordonnées bancaires. Examiner la réidentification. | [workshop](../../tests/workshop.test.ts) |
| 52. Clausier de rédaction | Vérifier l’origine, les droits et la version des clauses réutilisées. | [clauses](../../tests/clauses.test.ts) |
| 53. Assemblage des contrats | Revoir les champs substitués, incompatibilités et options retenues avant diffusion. | [contract-assembly](../../tests/contract-assembly.test.ts) |

### Suivi du cabinet

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 54. Actions à traiter | Contrôler l’affectation, y compris après retrait de droits ou absence. | [practice-dashboard](../../tests/practice-dashboard.test.ts) |
| 55. Espace client à durée limitée | Corrigé. Vérifier contenu, destinataire, accès courant, annotations et fin de validité. | [client-portal](../../tests/client-portal.test.ts) |
| 56. Signature électronique simple | Corrigé. Comparer PDF, version et preuve détachée. Vérifier séparément identité et pouvoirs. | [signatures](../../tests/signatures.test.ts) |
| 57. Du message à l’agenda | Vérifier le jour et les destinataires. Le fournisseur d’agenda peut conserver ses copies. | [workspace-beta4](../../tests/workspace-beta4.test.ts) |
| 58. Justificatifs et suivi client | Corrigé. Vérifier le destinataire unique et le droit d’export avant de copier une relance. | [client-followup](../../tests/client-followup.test.ts) |
| 59. Dépôt des justificatifs par le client | Corrigé. Lien à protéger, sans code distinct pour le dépôt simple. Tester révocation et clôture. | [client-deposits](../../tests/client-deposits.test.ts) |
| 60. Exécution des décisions | Corrigé. Refuser les règlements futurs déclarés reçus. Vérifier titre, notification et exécution. | [litigation](../../tests/litigation.test.ts) |
| 61. Échéancier et rappels | Corrigé. Distinguer rappel calendaire et délai procédural. Contrôler calendrier et prorogations. | [deadlines](../../tests/deadlines.test.ts) |
| 62. Contrats signés et préavis | Corrigé. Revoir le droit de télécharger le PDF. Vérifier clause, préavis et preuve de notification. | [contract-obligations](../../tests/contract-obligations.test.ts) |
| 63. Comparaison des contrats signés et avenants | Corrigé. Contrôler la portée du rapprochement des PDF et des preuves, notamment pour un avenant. | [signed-contracts](../../tests/signed-contracts.test.ts) |
| 64. Temps passé et budget | Vérifier temps validé et plafond avant imputation. Informer les personnes suivies. | [document-budgets](../../tests/document-budgets.test.ts) |
| 65. Honoraires et provisions | Rapprocher le relevé d’activité du compte détaillé tenu dans l’outil comptable. | [matter-fees](../../tests/matter-fees.test.ts) |
| 66. Préfacturation et règlements | Saisie de règlements et provisions réservée à l’essai fictif. Vérifier payeur, imputation et annulation. | [cabinet-hub](../../tests/cabinet-hub.test.ts) |
| 67. Aide juridictionnelle | Corrigé. Distinguer paiement et correction de l’attestation de fin de mission. Contrôler les pièces CARPA. | [matter-practice](../../tests/matter-practice.test.ts) |

### Remises et dépôts

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 68. Remise au client ou au confrère | Relire le manifeste, les noms et chaque fichier. Vérifier le destinataire et la preuve de remise. | [matter-delivery](../../tests/matter-delivery.test.ts) |
| 69. Copies PDF expurgées | Vérifier manuellement toutes les pages, le texte et les propriétés de la copie. | [pdf-redaction](../../tests/pdf-redaction.test.ts) |
| 70. Préparation d’un dépôt Télérecours | Exiger la preuve du dépôt dans le téléservice compétent. Le suivi interne ne dépose rien. | [matter-practice](../../tests/matter-practice.test.ts) |

### Espaces et connexions

| Fiche | Contrôle et décision | Test associé |
| --- | --- | --- |
| 71. Installation et premiers pas | Vérifier les sources, les sauvegardes et la restauration dans l’environnement cible. | [storage-maintenance](../../tests/storage-maintenance.test.ts) |
| 72. Espace personnel et cabinet | Corrigé. Revoir les comptes, invitations expirées, départs et attributions après changement de rôle. | [accounts](../../tests/accounts.test.ts) |
| 73. Confidentialité par dossier | Corrigé. Tester le masquage obligatoire, le double visa et les limitations d’export. | [policy-procedures](../../tests/policy-procedures.test.ts) |
| 74. Choix du fournisseur IA | Corrigé. Vérifier destination effective, compte et mode de facturation. Refuser le cloud en mode local. | [providers](../../tests/providers.test.ts) |
| 75. Relecture avant envoi et sessions temporaires | Contrôler l’aperçu final et distinguer conservation locale et conservation par les prestataires. | [privacy](../../tests/privacy.test.ts) |

## Contrôles communs et décisions avant tout dossier réel

### Direction du cabinet et responsable du dossier

- **Secret, conflits et mandat.** Revoir la décision de prise en charge, les pouvoirs, les destinataires et la confidentialité des correspondances entre avocats. La recherche d’un nom ou un visa technique ne décide pas du conflit. Le lien de dépôt simple donne accès à son détenteur. Utiliser le portail avec code séparé lorsque la situation l’exige, contrôler le destinataire par un autre canal et retenir une autre méthode si l’assurance d’identité reste insuffisante. [Loi du 31 décembre 1971, art. 66-5](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000020192999) et [RIN, art. 2 à 5](https://cnb.avocat.fr/rin/titre-premier-des-principes)
- **Démarches.** Distinguer une alerte interne de la notification, du dépôt, de la transmission à la CARPA ou de l’acte d’exécution. Contrôler le texte applicable, le point de départ, la juridiction, le calendrier, le canal et le récépissé. Le [CPC, art. 642](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006411003) illustre la nécessité de vérifier les règles propres à la procédure.
- **Signature.** Évaluer pour chaque acte la forme requise, l’identité, la capacité et les pouvoirs. Conserver ensemble la version, le PDF et la preuve détachée. Le contrôle de cohérence ne certifie ni l’identité civile ni l’heure du serveur. Un PDF importé peut comporter une signature dont Peritumia ne vérifie pas la validité. [Code civil, art. 1366](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032042461) et [1367](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032042456), [eIDAS, art. 25](https://eur-lex.europa.eu/eli/reg/2014/910/oj?locale=fr)
- **Honoraires.** Maintenir les écritures et le compte détaillé définitif dans l’outil approprié. Examiner la clientèle, le régime de TVA et l’enregistrement effectif des règlements avant toute évolution de la restriction fiscale. Le suivi d’aide juridictionnelle reste déclaratif. [RIN, art. 6 et 11](https://cnb.avocat.fr/rin/titre-deuxieme-des-activites) et [BOFiP, logiciels et systèmes de caisse](https://bofip.impots.gouv.fr/bofip/10691-PGP.html)

### Responsable du traitement et référent données

| Décision à documenter | Preuve attendue avant ouverture |
| --- | --- |
| Finalités et base de chaque traitement des clients, tiers, prospects, personnel et signataires | Registre adapté à l’activité, catégories de données et destinataires. Examiner séparément santé, données pénales et réutilisation pour la mémoire du cabinet. L’existence d’un mandat ne justifie pas toute réutilisation. [RGPD, art. 5 à 10](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) et [loi Informatique et Libertés, art. 46](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000037823133) |
| Information et demandes de droits | Conserver les notices remises aux collaborateurs, aux personnes contactées et aux clients, avant collecte directe. En cas de collecte indirecte, vérifier les délais et la portée d’une éventuelle exception liée au secret. Tester une demande d’accès en protégeant les tiers puis une rectification. [CNIL, transparence](https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence) et [RGPD, art. 12 à 22](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3) |
| Conservation et suppression | Fixer les durées par finalité, les restrictions d’archives et le sort des sauvegardes. Inclure les comptes sortants, les premières consultations, les brouillons, les journaux, les versions Word, les traces d’IA, les fichiers de l’éditeur et les preuves. Tester la réapplication des suppressions après restauration. Une fiche expirée n’est pas nécessairement effacée. [Détail des flux et durées](../privacy.md) |
| Risques et incidents | Consigner l’examen de la nécessité d’une AIPD pour le déploiement réel. Ne pas généraliser à un cabinet collectif le cas de l’exercice individuel. Documenter les violations, notifier l’autorité compétente lorsque requis, si possible sous 72 heures après en avoir pris connaissance, et évaluer l’information des personnes en cas de risque élevé. [Liste CNIL](https://www.legifrance.gouv.fr/cnil/id/CNILTEXT000039249797) et [RGPD, art. 32 à 35](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) |
| Sous-traitants, support et flux hors EEE | Inventorier les accès et lieux réels de traitement, les contrats et sous-traitants ultérieurs, les garanties de transfert et la suppression à la fin de la prestation. Inclure les services facultatifs, les agendas, la messagerie et tout relais réseau. [RGPD, art. 28](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) et [chapitre V](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre5) |

### Exploitant et responsable des outils IA

- **Autorisation par usage.** Décrire pour chaque fonction son but, le modèle, les documents et les outils accessibles. Désigner les responsables et vérifier la qualification du système, le rôle de chaque acteur et les règles applicables à la date du déploiement. La seule présence d’un avocat ne tranche pas la qualification. Examiner en particulier l’usage par ou pour une autorité judiciaire, les usages en règlement extrajudiciaire, la communication aux personnes et les sorties diffusées publiquement. Former les utilisateurs, leur faire vérifier les sources, les erreurs et la portée des simulations. [Règlement européen sur l’IA, art. 4, 6, 50, 113 et annexe III](https://eur-lex.europa.eu/eli/reg/2024/1689/oj?locale=fr) et [Commission européenne, transparence](https://ai-act-service-desk.ec.europa.eu/fr/ai-act/article-50)
- **Flux réels.** Vérifier les paramètres des fournisseurs, la conservation, la réutilisation, les garanties de confidentialité et les accès de support. Le forfait ChatGPT et la clé API restent deux choix distincts. Un nom de modèle et une adresse locale ne prouvent pas le lieu du traitement. Contrôler les alias et relais et [désactiver les fonctions cloud d’Ollama](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) si le traitement doit rester local. Le pseudonyme n’empêche pas la réidentification par les faits. [CNIL, anonymisation](https://www.cnil.fr/fr/lanonymisation-de-donnees-personnelles)
- **Exploitation.** Tester les rôles, la révocation, l’accès depuis un second appareil, le renouvellement des clés, la restauration, les certificats, les journaux du proxy et la suppression des copies de travail. Contrôler l’éditeur Euro-Office et l’antivirus dans le déploiement cible. Les états du centre de sécurité et du diagnostic sont des éléments techniques ou déclaratifs. [Guide CNIL](https://www.cnil.fr/fr/guide-de-la-securite-des-donnees-personnelles) et [guide de l’exploitant](../security/exploitation.md)

### Éditeur du site et distributeur

- **Vitrine.** Conserver la distinction entre visite du site et utilisation d’un cabinet auto-hébergé. Les mentions reposent sur le statut personnel déclaré et la transmission préalable des coordonnées à l’hébergeur. Requalifier en cas d’activité professionnelle. Contrôler en production la configuration du fournisseur, le refus et le retrait de mesure d’audience. Le choix du navigateur dure 180 jours. Les 24 heures de la session de mesure et les 12 mois de consultation standard Pro ne prouvent aucune durée globale de suppression. [LCEN, art. 1-1](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614), [CNIL, traceurs](https://www.cnil.fr/fr/cookies-et-autres-traceurs/que-dit-la-loi), [Vercel, session](https://vercel.com/docs/analytics/privacy-policy) et [fenêtres de consultation](https://vercel.com/docs/analytics/limits-and-pricing)
- **Distribution.** À chaque livraison, vérifier la disponibilité et la reconstruction des sources correspondantes, les notices et les licences des dépendances, images et polices. Contrôler séparément les droits de réutilisation des contenus LEGI, Judilibre, INPI et des modèles fournis par des tiers. Le ZIP des sources de l’application ne contient ni base de cabinet ni corpus LEGI complet. [AGPLv3, sections 5, 6 et 13](https://spdx.org/licenses/AGPL-3.0-only.html) et [inventaire des obligations](licensing.md)

## Vérification de cette révision

| Périmètre | Résultat local |
| --- | --- |
| Catalogue | 75 fiches, dans l’ordre du catalogue, avec un lien par fiche vers une suite existante. Le [test de couverture](../../tests/compliance-coverage.test.ts) vérifie la correspondance des intitulés et des fichiers. |
| Serveur, règles métier et scripts | 345 tests unitaires et d’intégration et 32 tests de scripts réussis. Compilation TypeScript et Vite et inventaire de 500 entrées npm vérifiés. |
| Application | 129 scénarios distincts réussis dans Chrome. Quatre groupes sur deux instances isolées avec ports différents. Après le dernier changement du masquage, nouvelle exécution des parcours concernés, dont la variante du nom. Éditeur Euro-Office local, corpus LEGI et fournisseurs simulés. Le scénario sur l’index LEGI complet reste hors de cet essai. |
| Vitrine compilée | 28 scénarios réussis avec mesure d’audience simulée. La redirection propre à Vercel n’a pas été testée en production. |
| Migration | Base fictive de la précédente révision de la bêta 11, trois invitations et trois questionnaires, deux démarrages de la nouvelle version. Contrôle du maintien des accès valides, du retrait des liens incertains, de la purge des brouillons expirés et de la persistance du nouvel accord. |
| Sources | Reconstruction du ZIP de 512 fichiers avec les dépendances installées. Démarrage local de la copie et contrôle HTTP de l’application, du dépôt, de la licence et de la notice. ZIP servi et somme SHA-256 identiques à la construction locale. |

Pour reproduire les contrôles, utiliser une copie de travail sans données réelles avec les dépendances installées. Configurer l’éditeur d’essai selon le [guide de développement](../developpement.md).

```sh
node --import tsx --test --test-concurrency=3 tests/*.test.ts
node --test scripts/*.test.mjs
npm run licenses:check
npm run build
(cd dist && shasum -a 256 -c peritumia-sources.zip.sha256)
PERITUMIA_TEST_LEGI=1 PERITUMIA_TEST_LEGI_OFFICE=1 CLAUSE_OFFICE_TEST=1 npm run test:e2e
npm run test:site
```

**Portée.** Cette revue croise les fonctions annoncées, les contrôles observés dans le code, la documentation et les essais sur données fictives. Elle ne valide pas au fond chaque acte, chaque résultat d’IA ou chaque dossier d’un cabinet. Les services tiers réels, la production, les images de diffusion et la restauration Docker de cette nouvelle construction n’ont pas été qualifiés. L’essai de restauration de la révision précédente est décrit [séparément](suivi-beta11.md).
