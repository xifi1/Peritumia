# Peritumia · Revue de conformité juridique de la bêta 11

**15 décembre 2026 · France et Union européenne · 0.1.0-beta.11**

**Avis de préparation à la RC — maintenir les essais sur données fictives.** Six parcours présentent des risques prioritaires. Avant d’ouvrir ces fonctions à un cabinet pilote sur dossiers réels, corriger les cas ci-dessous ou rendre indisponible la fonction exposée. La qualification fiscale de l’enregistrement des règlements mérite un examen distinct, même si les factures sont émises ailleurs.

Ce document est une revue du produit pour un cabinet d’avocats français. Les priorités proposées sont des choix de maîtrise du risque. Elles ne constituent ni un certificat de conformité, ni un constat de violation du secret ou du RGPD. Les règles de procédure citées concernent les instances civiles françaises dans leur champ respectif. Les autres contentieux, les règles locales du barreau, les conventions du cabinet et le déploiement effectif demandent une vérification propre.

## Décision proposée par parcours

| N° | Fonction | Priorité | Condition de validation |
|---|---|---|---|
| 1 | [Jugement, exécution et courrier](#1-jugement) | Avant RC | Un changement de demande impose de revoir le dispositif et les montants ambigus restent à qualifier. |
| 2 | [Facturation et règlements](#2-facturation) | Avant RC | Justifier le payeur et chaque imputation. Délimiter les usages fiscaux autorisés. |
| 3 | [Import d’arborescence](#3-import) | Avant RC | Réserver la communication aux pièces choisies et maîtriser les noms transmis. |
| 4 | [Commentaires et mentions](#4-commentaires) | Avant RC | Vérifier le fichier Word réellement remis au destinataire, y compris les annotations natives. |
| 5 | [Fiche client](#5-fiche-client) | Avant usage réel | Écarter les homonymes avant d’ouvrir les échanges. |
| 6 | [Absences et visas](#6-absences) | Avant RC | Signaler les tâches qui restent sans relecteur disponible. |
| 7 | [Impact d’une pièce](#7-impact) | Avant usage réel | Rendre visibles les écarts partiels et le périmètre analysé. |
| 8 | [Contrôle contradictoire](#8-contrôle) | Avant RC | Vérifier la pièce réellement citée et isoler les notes internes. |
| 9 | [Jurisprudence interne](#9-jurisprudence) | Avant usage réel | Justifier la réutilisation et contrôler la réidentification. |
| 10 | [Cabinet fictif](#10-essai) | Avant essai partagé | Afficher le repère d’essai pour chaque membre. |
| 11 | [Commandes rapides](#11-commandes) | Maintenir les contrôles | Conserver la séparation entre commandes et recherche, et les vérifications de droits. |
| 12 | [Installation et diagnostic](#12-installation) | Avant diffusion | Qualifier l’environnement et rendre disponibles les sources de la version fournie. |

### Ordre de traitement proposé

1. **Protéger les sorties.** Suspendre les remises qui n’ont pas été revues fichier par fichier et les courriers fondés sur des rapprochements incertains. Tester en premier le bordereau, le portail et la note Word.
2. **Fiabiliser les décisions.** Corriger la vérification des références et les absences sans relais effectif. Maintenir une vérification manuelle des sources et une liste nominative des tâches non reprises.
3. **Isoler la question fiscale.** Conserver la consultation des éléments à préparer. Réserver la saisie des versements aux essais fictifs jusqu’à la décision sur les usages couverts et les justificatifs attendus.

Ces mesures peuvent être conduites en parallèle. Le responsable de chaque dossier conserve la décision de communiquer une pièce ou un acte.

## 1. Jugement

**Risque de communiquer un résultat inexact.** Les deux extraits sont contrôlés, les lignes « À vérifier » sont écartées du courrier et un écart entre le montant ou le passage du jugement et le suivi suspend le courrier. Ces contrôles ne prouvent pas que le passage choisi tranche la demande concernée.

- **Reproduit** — le préremplissage propose 234,56 pour `1,234.56 €` et perd le signe de `-2 000 euros`. Une condamnation coupée juste avant le montant peut être proposée sans la ligne suivante. Une rente mensuelle peut perdre sa périodicité dans la valeur chiffrée.
- **Lecture du code** — remplacer une demande peut conserver le dispositif et le sort précédents. Le serveur vérifie la présence des extraits mais accepte le même extrait dans les deux rôles. Un montant inconnu peut être confondu avec une obligation non pécuniaire. Un passage du dispositif est exigé même pour documenter une demande non retrouvée. Le courrier appelle « page » un numéro de bloc DOCX ou TXT.
- **À vérifier après correction** — changer de demande ou de partie réinitialise le rapprochement. Tester un même document contenant plusieurs chefs, deux demandes de montant identique, une négation, un montant sur deux lignes et une somme périodique. Laisser les formats incertains à saisir. Distinguer « non retrouvé », « non chiffré » et « obligation de faire ». Suspendre la diffusion tant que le sens, les parties, l’unité et la source restent incertains. Réserver les numéros de page aux sources paginées.

Le dispositif porte la décision. Une absence de réponse repérée peut nécessiter l’examen d’une omission de statuer. Le suivi interne d’une obligation ne détermine ni la force exécutoire, ni la notification, ni le délai de recours. Exiger une vérification distincte avant tout acte d’exécution. Voir le [CPC, art. 455](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410706), [463](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410715), [480](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000039725797) et [503](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410778/2026-06-21).

**Code** · [Sélection des extraits](../../src/Judgment.tsx#L72-L80) · [Montants et suggestions](../../shared/legal-review.ts#L375-L404) · [Courrier](../../server/legal-review.ts#L345-L399) · [Contrôles des lignes](../../server/legal-review.ts#L477-L546) · [Page ou bloc](../../src/PieceViewer.tsx#L89-L92)

## 2. Facturation

### Le payeur et l’affectation

**Reproduit** — un versement de 200 € solde deux factures de 100 € de clients distincts. L’écran demande une confirmation générale. Les droits, les soldes, les révisions et le total sont vérifiés en une opération. Le logiciel n’exécute aucun virement. Il ne conserve toutefois ni la qualité du payeur, ni la référence de son mandat, ni ses instructions d’imputation.

Pour les honoraires, le [RIN, art. 11.3](https://cnb.avocat.fr/rin/titre-deuxieme-des-activites) vise le client ou son mandataire. Un mandataire commun est possible. Lorsqu’un même débiteur a plusieurs dettes, tenir compte de son choix puis, à défaut, des règles subsidiaires de l’[article 1342-10 du Code civil](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032035255). Le regroupement par nom ne démontre ni l’identité du débiteur ni un mandat.

**Critère de reprise** — choisir le payeur et le ou les débiteurs vérifiés. Pour deux clients distincts, refuser le lot entier sans justification du pouvoir pour chacun. Tester la même opération avec un mandat commun vérifié et des instructions concordantes. Conserver une référence au justificatif, sans recopier inutilement un relevé bancaire. Prévoir une correction traçable et une réconciliation avec le logiciel comptable.

### Le relevé remis au client

**Reproduit** — après paiement intégral d’une prestation de 100 €, la préfacturation indique un solde nul, alors que le relevé reste à la même révision avec la seule prestation. Un nouveau partage de ce relevé ne restitue pas le règlement. L’avertissement relatif à la valeur de facture ne suffit pas à en faire un compte définitif.

L’[article 12 du code de déontologie](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047776364) et le [RIN, art. 11.7](https://cnb.avocat.fr/rin/titre-deuxieme-des-activites) distinguent la tenue par dossier, avec l’exception prévue pour le forfait global, et la remise d’un compte détaillé avant le règlement définitif. Identifier clairement le relevé d’activité dans Word et au portail. Renvoyer au compte établi ailleurs ou produire un état rapproché distinguant honoraires, émoluments tarifés, frais, débours, provisions, sommes reçues et solde. Préserver les versions déjà remises.

### La qualification fiscale reste ouverte

**Point à trancher avant un encaissement réel.** La saisie par dossier et la ventilation centralisée mémorisent des paiements sans écriture comptable obligatoire, immédiate et automatique identifiée dans ces parcours. La suppression du dossier entraîne celle des lignes de suivi en base active. L’export CSV, l’audit d’activité et la sauvegarde chiffrée ne démontrent pas à eux seuls les garanties fiscales requises.

- Le [CGI, art. 286, I, 3° bis et II](https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069577/LEGISCTA000006162565/2026-10-06) et la [doctrine BOI-TVA-DECLA-30-10-30, I et II](https://bofip.impots.gouv.fr/bofip/10691-PGP.html) conduisent à examiner la fonction réellement utilisée, le statut TVA, la clientèle et la chaîne d’enregistrement. La délivrance volontaire d’une facture à un particulier et le caractère libre du logiciel ne suffisent pas à exclure le régime.
- Distinguer notamment clientèle exclusivement professionnelle, clientèle mixte, franchise en base et opérations exclusivement exonérées. Examiner séparément le tempérament du § 35 pour **tous** les paiements passant par un établissement admissible, avec justificatifs. Une référence bancaire saisie ne démontre pas cette condition.
- **Décision proposée** — garder désactivée la saisie des règlements et provisions réels dans les configurations non qualifiées. Si le dispositif de caisse s’applique, documenter inaltérabilité, sécurisation, conservation et archivage, ainsi que le justificatif applicable. Aucune certification ni attestation de conformité fiscale de cette version n’a été établie dans cette revue. Réexaminer la [recodification au 1er janvier 2027](https://bofip.impots.gouv.fr/bofip/15140-PGP.html/ACTU-2026-00126), notamment le [CIBS, futur art. L. 216-40](https://www.legifrance.gouv.fr/codes/id/LEGISCTA000054526942/2027-01-01), avant toute utilisation à cette date.
- Conserver dans l’outil compétent l’émission des factures et, selon le cas, la [facturation électronique et la transmission réglementaire des données](https://www.impots.gouv.fr/professionnel/questions/dans-le-cadre-de-la-reforme-de-la-facturation-electronique-comment-devrais). Ne pas assimiler le suivi des honoraires au maniement de fonds pour compte de tiers.

**Code** · [Ventilation](../../server/prebilling.ts#L299-L388) · [Confirmation](../../src/CabinetBilling.tsx#L420-L451) · [Enregistrement par dossier](../../server/prebilling.ts#L235-L289) · [Relevé](../../server/matter-fees.ts#L111-L161) · [Portail](../../server/client-portal.ts#L109-L119) · [Suppression en cascade](../../server/prebilling.ts#L25-L33) · [Suppression du dossier](../../server/store.ts#L653-L666)

## 3. Import

**Reproduit** — avec le libellé « Échange », le bordereau DOCX conserve aussi le nom du fichier source. Le chemin complet n’y figurait pas dans l’essai. Le bordereau prend toutes les pièces non adverses du dossier. Un ZIP de remise non expurgé utilise également le nom d’origine. La génération n’envoie rien automatiquement.

**Lecture du code** — les fichiers admissibles non dupliqués peuvent être cochés sur plusieurs pages. Le filtre ne réduit pas la sélection totale. Une confirmation est requise et le chemin relatif est annoncé, puis conservé avec l’original. Le nom d’un répertoire peut déjà renseigner sur un tiers, sa santé ou un autre dossier.

Les [articles 2, 3 et 5.5 du RIN](https://cnb.avocat.fr/rin/titre-premier-des-principes) et l’[article 66-5 de la loi du 31 décembre 1971](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000023780802) imposent une attention particulière aux échanges entre avocats. La seule présence du mot « officielle » dans un nom de fichier ne permet pas de conclure que les conditions de l’exception sont réunies.

**Critère de reprise** — importer une consultation interne, une correspondance confidentielle et une facture réparties sur deux pages. Offrir une reprise sans chemin et une revue de la sélection entière. Distinguer classement interne et communicabilité. Après sélection de la seule facture, inspecter le bordereau, le ZIP, son inventaire et les noms de fichier. Aucun nom confidentiel ne doit sortir. Conserver l’original intact. Présenter le bordereau comme projet à finaliser et rappeler, pour la communication relevant du RIN, la numérotation, le cachet, la date et la signature à vérifier.

**Code** · [Sélection](../../src/FolderImport.tsx#L60-L105) · [Liste paginée](../../src/FolderImport.tsx#L321-L330) · [Import](../../server/document-tools.ts#L83-L111) · [Périmètre du bordereau](../../server/index.ts#L566-L575) · [Nom source](../../server/piece-register.ts#L13-L24) · [Remise](../../server/matter-delivery.ts#L312-L334)

## 4. Commentaires

**Reproduit** — le commentaire interne Peritumia reste hors du DOCX. En revanche, un commentaire natif Word invisible dans l’aperçu textuel reste dans le DOCX téléchargé après une publication manuelle, même pour une version présentée comme définitive. L’écran demande déjà de vérifier les métadonnées. Le contrôle distinct de revue avant transmission sait repérer les commentaires et révisions. Le portail vérifie les visas applicables sans imposer cette même inspection au fichier remis.

**Critère de reprise** — préparer un DOCX avec un commentaire Word résolu, une révision et un fil Peritumia. Inspecter le fichier exact avant partage. Demander une copie nettoyée pour une version finale ou, pour une véritable relecture externe, une décision explicite et tracée sur les annotations voulues. Préserver l’original et lier les visas à la copie effectivement transmise. Vérifier également l’absence des annotations internes dans les exports PDF.

**Autre cas reproduit** — après calcul du bilan de clôture, un nouveau commentaire avec mention laisse le bilan valide. Le dossier peut être fermé, la mention disparaît de l’accueil et le fil reste ouvert en lecture seule. Inclure les fils accessibles et leurs révisions au bilan, avec résolution ou report justifié. C’est une mesure de diligence proposée pour éviter la perte d’une instruction. Un commentaire ne constitue pas un visa.

**Fondement** · [RIN, art. 1.3, 2 et 3](https://cnb.avocat.fr/rin/titre-premier-des-principes) · [RGPD, art. 25 et 32](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4)

**Code** · [Avertissement](../../src/ClientPortal.tsx#L439-L444) · [Visas](../../server/client-portal.ts#L121-L130) · [Aperçu et téléchargement](../../server/client-portal.ts#L437-L468) · [Contrôle Word existant](../../server/preflight-rules.ts#L234-L250) · [Mentions](../../server/document-threads.ts#L109-L130) · [Clôture](../../server/matter-closure.ts#L41-L91)

## 5. Fiche client

**Reproduit** — deux « Camille Martin » ayant des coordonnées différentes apparaissent ensemble. L’ouverture de la fiche charge le texte d’un échange de l’homonyme avant vérification. La sélection explicite protège le cumul financier. Elle ne filtre pas au préalable les échanges. Le compte avait accès aux deux dossiers. L’essai démontre un risque de confusion et de consultation excessive, sans établir d’accès hors habilitation.

**Critère de reprise** — afficher seulement les éléments utiles à la distinction initiale. Vérifier dans la réponse du serveur qu’aucun échange, solde détaillé ou contrat de l’autre personne n’est chargé avant sélection. Utiliser un identifiant client validé pour le regroupement durable, avec séparation réversible et contrôle des accès après révocation. Conserver le nom comme aide à la recherche. Voir le [RIN, art. 1.5, 2 et 4](https://cnb.avocat.fr/rin/titre-premier-des-principes), le [RGPD, art. 5](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) et [25](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4).

**Code** · [Réponse par nom](../../server/cabinet.ts#L136-L161) · [Sélection et soldes](../../src/CabinetHub.tsx#L311-L349) · [Échanges affichés](../../src/CabinetHub.tsx#L414-L438)

## 6. Absences

**Reproduit** — B demande à A de viser un document. A confie ses visas à B. Le relais apparaît actif, mais A conserve le visa et B n’en voit aucun. La protection contre l’autovisa fonctionne. Le titulaire n’est pas averti que ce visa reste sans remplaçant. Deux délégations réciproques sur une même période sont aussi acceptées, sans propagation automatique.

**Critère de reprise** — contrôler au départ puis à chaque nouvelle demande les visas sans remplaçant éligible. Prévenir les deux personnes et proposer un autre rédacteur habilité. Signaler les relais circulaires. Rejouer avec un double visa, une échéance urgente, un retrait des droits, une clôture et la fin de période. Maintenir le nom de l’auteur effectif et l’interdiction de se viser soi-même.

Le [code de déontologie, art. 3 et 13](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000047774060) fonde l’exigence de diligence et de suivi de la mission. Le rôle de rédacteur est une habilitation technique. Ce relais interne ne confère ni qualité d’avocat, ni mandat de représentation, ni pouvoir de signer un acte. La suppléance pour empêchement par force majeure suit les [articles 46 à 48 du même décret](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000047774060). Limiter les données d’absence aux informations utiles à l’organisation, sans motif médical.

**Code** · [Habilitations à la date du jour](../../server/absences.ts#L103-L135) · [Création](../../server/absences.ts#L179-L229) · [Éligibilité au visa](../../server/version-approvals.ts#L81-L96) · [Auteur effectif](../../server/version-approvals.ts#L280-L304) · [Promesse affichée](../../src/CabinetAbsences.tsx#L112-L116)

## 7. Impact

**Reproduit** — deux extraits portant le même total de 9 000 € réparti en 6 000 + 3 000 puis 5 000 + 4 000 peuvent ne signaler que des termes communs. La présence d’une valeur partagée suffit à écarter l’alerte sur les montants. La comparaison des dates présente la même limite dans le code. L’interface indique les limites de volume et laisse la décision au relecteur.

**Critère de reprise** — comparer les ensembles de valeurs en tenant compte des libellés, afficher les différences partielles et tester la perte d’une date parmi plusieurs. Maintenir le lien vers chaque passage et documenter les documents ou versions non examinés. Une alerte oriente la relecture. Son absence ne valide pas les faits. Voir le [RIN, art. 1.3 et 1.5](https://cnb.avocat.fr/rin/titre-premier-des-principes).

**Code** · [Différences](../../shared/litigation-analysis.ts#L43-L57) · [Comparaison](../../shared/legal-review.ts#L178-L246) · [Périmètre](../../server/legal-review.ts#L217-L254) · [Alerte d’analyse partielle](../../src/LegalReview.tsx#L269-L292)

## 8. Contrôle

**Reproduit** — le projet invoque la pièce nº 1 pour 8 000 €. Elle indique 900 €. Un extrait plus proche de la pièce nº 2, non citée, indique 8 000 €. L’écart peut alors disparaître si cette pièce arrive en tête. Deux phrases qui affirment et nient respectivement qu’une livraison tardive est établie peuvent aussi passer sans alerte.

**Critère de reprise** — examiner en priorité le contenu de la pièce précisément citée, dans les deux ordres d’import. Présenter les autres rapprochements séparément. Signaler une référence non vérifiable, une négation susceptible d’inverser le sens et l’absence de communication documentée. Vérifier la concordance entre écritures, bordereau et pièces effectivement communiquées.

Le contrôle compare les éléments disponibles au cabinet. Il ne prouve ni la communication spontanée des pièces ni le respect du temps utile au contradictoire, au sens des [articles 15](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006410108/2026-06-25) et [132 du CPC](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000021450408/2026-09-17). En procédure écrite devant le tribunal judiciaire et en appel, vérifier les règles propres à la procédure et à la date de l’instance, notamment les [articles 768](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000039623422) et [954](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000048869062).

**Interaction avec l’impact documentaire** — la note Word de relecture peut inclure des extraits de pièces, des objections et des justifications internes. Elle devient un projet ordinaire, sélectionnable pour un partage manuel sous réserve des contrôles habituels. Le contrôle distinct de transmission repère certaines mentions textuelles. Ajouter un statut interne attaché au document et aux copies, indépendant du titre. Essayer un renommage puis un partage au portail. Exiger une copie revue pour le destinataire et conserver une trace de la décision. Voir le [RIN, art. 2, 3 et 5](https://cnb.avocat.fr/rin/titre-premier-des-principes).

**Code** · [Choix du meilleur extrait](../../shared/legal-review.ts#L120-L158) · [Renvois et pièces](../../shared/legal-review.ts#L315-L343) · [Note Word](../../src/LegalReview.tsx#L153-L198) · [Contrôle lexical](../../server/preflight-rules.ts#L276-L285) · [Partage manuel](../../server/client-portal.ts#L170-L185)

## 9. Jurisprudence

**Garanties présentes** — publication interne par un administrateur habilité après aperçu, consultation conditionnée aux droits sur le dossier source et à la présence des passages. Une fiche est reliée à l’affaire d’origine. La recherche est limitée à l’espace concerné.

**Reproduit** — masquer « Élodie Durand » laisse passer « Elodie Durand ». Même après remplacement du nom, une juridiction, une date et des faits rares peuvent identifier une personne. La documentation avertit déjà du masquage partiel. Traiter ces fiches comme potentiellement identifiantes et confidentielles. Voir les [recommandations de la CNIL sur l’anonymisation](https://www.cnil.fr/fr/lanonymisation-de-donnees-personnelles).

**Lecture du code** — la divergence d’une obligation qui suspend le courrier ne déclenche pas la même alerte à la publication ou à la consultation d’une fiche. Une modification légitime du suivi peut coexister avec une décision exacte. Afficher l’écart et demander une nouvelle vérification du jugement, sans réécrire l’historique.

**Critère de reprise** — tester accents, ponctuation, variantes, noms de tiers et identification par recoupement. Documenter la finalité de réutilisation, sa compatibilité éventuelle avec la collecte d’origine, les destinataires, la base juridique et la durée. Préférer une synthèse abstraite lorsque les faits individualisants ne sont pas nécessaires. Vérifier le retrait, la perte des droits et la suppression de la source. Pour les données de santé ou pénales, l’autorisation d’instruire une affaire ne suffit pas à justifier toute capitalisation ultérieure. Voir le [RGPD, art. 5, 6 § 4, 9 et 10](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) et la [loi Informatique et Libertés, art. 46](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000037823133).

**Code** · [Masquage](../../shared/cabinet-memory.ts#L19-L46) · [Recherche et preuve](../../server/legal-review.ts#L283-L341) · [Contrôle du courrier](../../server/legal-review.ts#L361-L370) · [Publication](../../server/legal-review.ts#L557-L599)

## 10. Essai

**Reproduit sur deux comptes fictifs, SMTP désactivé** — le créateur voit le repère d’essai. Un rédacteur invité reçoit bien les deux dossiers partagés sous le nom « Cabinet des Alizés · Essai fictif », mais la condition d’affichage de son repère et du guide est fausse. L’espace personnel du créateur reste vide. La création est réservée au profil local. L’exercice fonctionne sans clé IA.

**Critère de reprise** — identifier l’espace fictif pour tous ses membres, indépendamment du créateur. Distinguer « retrouver mon essai » et « cet espace est un essai ». Expliquer la persistance, les invitations, les sauvegardes et la possibilité d’importer des documents réels. Prévoir un moyen d’effacer les seules données d’essai après confirmation. Un espace distinct dans la même installation ne constitue pas un environnement isolé de tout connecteur. Vérifier qu’aucun utilisateur n’est incité à y recopier un dossier réel.

**Code** · [Création](../../server/trial-workspace.ts#L223-L263) · [Identité](../../server/auth.ts#L273-L292) · [Invitations](../../server/auth.ts#L1007-L1027) · [Indicateur](../../src/App.tsx#L267) · [Parcours](../../src/TrialWorkspace.tsx#L73-L97) · [RGPD, art. 25](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4)

## 11. Commandes

**Lecture du code, sans obstacle juridique propre identifié.** Le préfixe `>` et le filtre « Commandes uniquement » empêchent la recherche de contenu pour cette requête. Une saisie ordinaire d’au moins deux caractères peut être adressée à l’API de l’installation après 280 ms. Le raccourci seul ne déclenche pas une consultation d’un fournisseur IA. La liste s’adapte au rôle et au dossier actif.

**Critère de maintien** — vérifier avec un lecteur puis un ancien membre que les résultats et les ouvertures restent soumis aux droits actuels côté serveur. Ne pas envoyer les termes, noms de dossiers ou extraits à un service d’audience. Contrôler aussi les journaux du proxy de l’exploitant. Les noms de clients et l’agenda sont couverts par le [RIN, art. 2.2](https://cnb.avocat.fr/rin/titre-premier-des-principes).

**Code** · [Modes et envoi](../../src/WorkspaceSearch.tsx#L56-L138) · [Actions par rôle](../../src/App.tsx#L3939-L4055) · [Recherche de l’espace](../../server/workspace-search.ts#L31-L54) · [Authentification](../../server/index.ts#L193-L200)

## 12. Installation

**Lecture du code et tests sur moteur simulé** — le diagnostic vérifie notamment le moteur, les ressources et les services. Le contrôle du disque Docker utilise une image déjà disponible, sans téléchargement par le diagnostic. L’installation télécharge des dépendances et prépare une configuration privée. Le lanceur protège une installation existante contre la réinitialisation par le raccourci. L’option `--docker-hub` cible encore la bêta 10.2. Le raccourci local n’est pas destiné au serveur HTTPS.

**Avant exploitation** — présenter le diagnostic comme un contrôle technique de disponibilité. Vérifier séparément le contexte Docker, l’accès à l’hôte, les volumes, la conservation des journaux, les copies hors site, la séparation du kit et le rétablissement effectif sur copie. Fixer la responsabilité des prestataires ayant accès aux données. Le seul statut de service sain ne démontre pas la conformité aux [articles 28 et 32 du RGPD](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4).

**Avant diffusion** — le contrôle des licences et des 500 entrées npm a réussi. Le lien du produit pointe vers le dépôt général. Pour les personnes tenues par l’[AGPL-3.0-only, §§ 5, 6 et 13](https://spdx.org/licenses/AGPL-3.0-only.html), vérifier les obligations selon le mode de distribution, les modifications et les interactions à distance. Fournir l’accès effectif aux sources correspondantes de la version servie lorsque requis, conserver les notices, examiner séparément les composants tiers et les images. L’archive locale et son empreinte facilitent cette démarche. Elles ne démontrent ni sa mise à disposition effective ni l’exhaustivité des sources tierces nécessaires.

**Code et preuves** · [Diagnostic et installation](../../scripts/peritumia.sh#L270-L385) · [Profil serveur](../../scripts/peritumia-server.sh#L1-L11) · [Lien proposé](../../src/LegalPages.tsx#L373-L374) · [Revue des licences du projet](licensing.md) · [Tests du lanceur](../../scripts/prebuilt-image.test.mjs#L275-L349)

## Conditions communes à l’exploitation en cabinet

La [notice de l’installation](../privacy.md) décrit les nouveaux traitements et la persistance des données. Les décisions suivantes appartiennent au responsable du traitement pour son environnement. Les documenter avant d’utiliser des dossiers réels.

| Responsable proposé | Décision et preuve à conserver |
|---|---|
| Direction du cabinet | Désigner les responsables de la relecture, du secret et des situations de conflit. Valider les destinataires des partages et les règles de production des correspondances entre avocats. Conserver un exemple de contrôle réussi portant sur une copie de remise. [Loi de 1971, art. 66-5](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000023780802) et [RIN, art. 1 à 5](https://cnb.avocat.fr/rin/titre-premier-des-principes). |
| Cabinet et référent données | Inscrire les traitements réguliers au registre, notamment la réutilisation des dossiers, les mentions, les relais et le suivi financier. Distinguer clients, tiers et personnel. Pour chaque finalité, choisir une base de l’article 6 et examiner séparément les articles 9 et 10 si nécessaire. L’article 9 § 2 f exige la nécessité pour un droit en justice. L’article 46, 2° de la loi française limite le traitement des données pénales par les auxiliaires de justice aux besoins stricts de leurs missions légales. [RGPD, chap. II](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2), [art. 30](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4) et [loi du 6 janvier 1978, art. 46](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000037823133). |
| Référent données | Adapter l’information des personnes, y compris les collaborateurs, et la procédure d’accès et de rectification. Apprécier au cas par cas l’exception de secret de l’article 14 § 5 d en collecte indirecte et protéger les droits des tiers lors de la délivrance d’une copie. [RGPD, art. 13 à 16](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3). |
| Cabinet et informatique | Fixer par finalité la durée active, le passage éventuel en archive à accès restreint et la purge. Inclure chemins, versions, commentaires résolus, mentions, dossiers clos, enseignements, justificatifs et sauvegardes. Prévoir le gel nécessaire à la défense d’un droit et la conservation des données financières requises indépendamment de la suppression d’un dossier. Tester la réapplication des suppressions après restauration. [RGPD, art. 5](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre2) et [17](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3). |
| Responsable du traitement | Consigner l’examen de la nécessité d’une analyse d’impact sur la protection des données. La [liste CNIL de 2019](https://www.legifrance.gouv.fr/cnil/id/CNILTEXT000039249797) vise notamment l’exercice individuel de l’avocat. Ne pas étendre cette dispense indistinctement à une structure collective. Vérifier les listes applicables, le volume, la sensibilité et les recoupements. Réaliser l’analyse avant les traitements à risque élevé qui la requièrent. [RGPD, art. 35](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4). |
| Exploitant et prestataires | Déterminer les rôles d’après les accès réels, contractualiser les sous-traitances, vérifier les lieux d’hébergement et de support, les éventuels transferts, les habilitations et le traitement des incidents. Pour un mauvais destinataire, prévoir révocation, conservation des preuves, évaluation du risque, documentation et notifications si les conditions sont réunies. [RGPD, art. 25, 28, 32 à 34](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4), [chap. V](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre5) et [guide CNIL sur les habilitations](https://www.cnil.fr/fr/securite-gerer-les-habilitations). |

### Portée des traitements automatisés

Pour les nouveaux rapprochements examinés, le code compte les termes communs, compare des dates et des chiffres et propose des extraits. Les décisions de relecture et la préparation des suites supposent des actions humaines. La revue n’a identifié dans ces parcours aucune décision exclusivement automatisée produisant les effets visés par l’[article 22 du RGPD](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3). En pratique, donner au relecteur accès aux originaux, le temps de vérifier et le pouvoir réel de corriger ou de refuser.

L’exécution locale ne tranche pas la qualification d’un système d’IA. Pour les règles de comparaison observées, documenter la capacité d’inférence, la finalité et la place de l’utilisateur au regard de l’[article 3 du règlement européen sur l’IA](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-3) et du [considérant 12](https://ai-act-service-desk.ec.europa.eu/en/ai-act/recital-12). Le seul usage par un cabinet d’avocats ne suffit pas à caractériser le cas de l’[annexe III, point 8 a](https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3), qui vise notamment l’assistance à une autorité judiciaire ou pour son compte et certains usages analogues de règlement extrajudiciaire. Réexaminer séparément l’OCR, les modèles optionnels, les flux vers les fournisseurs et toute évolution de la finalité.

## Périmètre et preuves

- **Référence** — archive `peritumia-0.1.0-beta.11-source.tar.gz`, SHA-256 `a713f3525311768ea0ca077a67f8b8c06641a1a45fe360761e024a3437c7c1e3`. Empreinte vérifiée et contenu des 812 fichiers comparé au répertoire de travail avant rédaction. Le présent rapport accompagne l’archive sans la modifier.
- **Contrôles rejoués** — 37 tests applicatifs réussis sur les suites ci-dessous et 13 tests du lanceur sur Docker simulé. Le premier essai de confidentialité n’a pas pu démarrer son serveur isolé dans le bac à sable. Les 37 contrôles ont réussi lors de la relance avec l’accès local requis. Inventaire des licences vérifié. Les essais complémentaires cités comme reproduits ont utilisé des données fictives. Ils restent à intégrer aux tests de non-régression lors des corrections.
- **Limites** — lecture du code et des documents, essais ciblés et vérification des textes cités. Pas d’envoi à un fournisseur d’IA, de message réel, de déclaration fiscale ni de mise en production. L’API documentaire Légifrance était limitée par son quota. Les textes concernés ont été vérifiés sur les publications officielles en ligne. L’installation réelle d’un cabinet, son hébergeur, ses contrats et sa situation fiscale effective n’ont pas été audités.

### Commandes de contrôle

Depuis la racine d’une copie de test avec les dépendances du projet installées, utiliser un terminal Bash ou Zsh.

```sh
node --import tsx --test tests/{cabinet-hub,cabinet-flows,legal-review,document-tools,trial-workspace,matter-delivery,client-portal,preflight,privacy,context-research,security-center}.test.ts
node --test scripts/prebuilt-image.test.mjs
npm run licenses:check
```

**Décision à consigner pour chaque point prioritaire** — responsable nommé, version corrigée ou fonction neutralisée, résultat du scénario contradictoire et validation par un praticien. Pour le suivi des règlements, joindre la qualification fiscale retenue et ses justificatifs avant d’autoriser l’usage réel.
