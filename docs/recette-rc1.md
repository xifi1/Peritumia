# RC1 · Recette des pilotes et du praticien

**Fiche à remplir.** Les douze parcours restent à essayer par les pilotes et à apprécier par un praticien. Les résultats des tests automatiques se consignent séparément. Cette fiche ne vaut ni avis juridique ni autorisation de traiter des dossiers réels.

## Préparer la séance

Utilisez exclusivement des données et comptes fictifs sur une installation locale isolée avec Euro-Office. Le site public et sa démo ne permettent pas cette recette. Gardez les connexions externes désactivées et ne transmettez aucun document. Le [cas de la bêta 11](beta11.md#suivre-le-dossier-de-latelier-des-brumes) sert de référence pour tester la révision candidate.

Suivez les lignes dans l’ordre indiqué. Les numéros reprennent le [suivi des douze corrections](legal/suivi-beta11.md). **A** crée le cabinet d’essai et l’administre. Depuis cet essai, A invite par lien **B** et **C** avec le rôle **Éditeur**. Ouvrez chaque compte dans un profil de navigateur distinct. Utilisez **ESSAI-01** sauf indication contraire.

## Dérouler les douze parcours

| N° et parcours | Manipulation | Résultat à contrôler |
| --- | --- | --- |
| 12 · [Installation](installation.md#prérequis) | Depuis les sources candidates sur un poste vierge, lancez `./scripts/peritumia.sh doctor`, contrôlez le contexte Docker puis lancez `./scripts/peritumia.sh install` sans option. Rangez le kit de secours à part. | Le diagnostic vise l’hôte prévu. [L’application locale](http://127.0.0.1:8090/app) permet de créer A. Relancez `doctor` et notez tout service indisponible. Réservez `install` aux installations neuves. |
| 10 · [Cabinet fictif](premiers-pas.md#découvrir-le-cabinet-fictif) | Choisissez **Essayer avec des dossiers fictifs**. Sortez par **Mon compte → Espace actif** puis choisissez **Reprendre l’essai**. | Le Cabinet des Alizés contient toujours deux dossiers, cinq pièces et un projet. Ils restent absents de l’espace initial. Vérifiez le repère **Essai** chez les invités. |
| 11 · Commandes | Ouvrez ESSAI-01, puis **Ctrl K** ou **⌘ K**. Saisissez `>jugement`, validez avec Entrée. Rouvrez la recherche, puis Échap. | Seules des commandes sont proposées. **Exécution des décisions** s’ouvre sur le bon dossier. Échap ferme la recherche. |
| 7 · [Impact](analyse-dossier.md#mesurer-limpact-dune-nouvelle-pièce) | Sur l’accueil, choisissez **Vérifier la date de livraison**. Analysez le bon du transporteur et ouvrez les deux sources et le **Périmètre du contrôle**. | Le bon non signé indique le 16 novembre 2025, les conclusions adverses le 20. Repérez la version du projet concernée et expliquez pourquoi la date reste contestée. |
| 8 · [Contrôle contradictoire](analyse-dossier.md#contrôler-un-projet-décritures) | Contrôlez le **Projet de conclusions à relire**. Sur le renvoi à la pièce nº 101, choisissez **Consigner ma relecture**, **À corriger**, justifiez et créez une réserve. | La pièce manque. **Chronologie et passation** reprend la réserve et la version concernée. Aucune preuve de communication ne se déduit de ce contrôle. |
| 1 · [Jugement](analyse-dossier.md#analyser-un-jugement-et-préparer-le-courrier-au-client) | Rapprochez la demande adverse et le dispositif. Vérifiez d’abord l’état **À vérifier**, puis confirmez **Partiellement accueillie**. Contrôlez les parties avant de créer le suivi et le courrier Word. | La demande incertaine reste hors du suivi et du courrier. Sur 6 000 € demandés, l’Atelier des Brumes doit 4 500 € à Mobilier Solance. Le surplus est rejeté. Comparez le courrier au jugement. |
| 9 · [Jurisprudence interne](analyse-dossier.md#retrouver-la-jurisprudence-du-cabinet) | A prépare une fiche depuis cette demande, vérifie le masquage, renseigne la justification fictive et la date de fin, puis publie dans l’essai. Recherchez depuis ESSAI-02, retirez depuis ESSAI-01 et recommencez la recherche. | A peut rouvrir le dispositif avant retrait. Après retrait, la fiche disparaît de la recherche. Relevez les indices indirects qui permettraient de reconnaître les parties. |
| 5 · [Clients](cabinet.md#retrouver-les-dossiers-dun-client) | Avec `>clients`, A compare les coordonnées de l’Atelier des Brumes dans les deux dossiers, puis utilise **Rapprocher ou séparer des dossiers** après vérification de l’identité fictive. | Les fiches restent distinctes malgré le nom commun. Les deux dossiers figurent sur une même fiche après confirmation. |
| 2 · [Facturation](cabinet.md#ventiler-un-versement) | Dans `>facturation`, A ventile 500 € fictifs du client entre **FAC-ESSAI-01** (360 €) et **FAC-ESSAI-02** (140 €). Renseignez des références fictives de versement, d’instructions et de rapprochement. Dans **Règlements**, choisissez **Annuler ce versement** avec motif et référence de correction. | Soldes respectifs de 0 € et 100 €, puis de 360 € et 240 € après annulation. L’historique conserve les deux parts et la correction. Dans l’espace initial, vérifiez que les nouvelles saisies de règlements d’honoraires et provisions restent bloquées. Reprenez l’essai. |
| 3 · [Arborescence](import-et-commentaires.md#importer-une-arborescence) | Dans un nouveau dossier partagé vide, importez deux sous-répertoires contenant une facture TXT, sa copie identique et une note TXT distincte. Laissez les chemins décochés. Autorisez seulement la facture avec un nouvel intitulé. | Deux pièces distinctes, internes au départ. Seule la facture apparaît sous l’intitulé vérifié dans le bordereau et le ZIP de remise. Inspectez aussi les fichiers et l’inventaire. |
| 4 · [Relecture](import-et-commentaires.md#commenter-une-sélection-dans-word) | De retour dans ESSAI-01, A sélectionne un passage unique du projet enregistré. Dans **Commentaires internes**, mentionnez B avec le texte `RELECTURE-42`. B ouvre **Mes mentions dans Word**, répond et résout le fil. | Après actualisation, la mention disparaît de l’accueil. L’historique garde le passage et sa version. Le marqueur est absent des exports Word et PDF. |
| 6 · [Absence](cabinet.md#organiser-une-absence) | B demande le visa de A sur le projet via **Historique → Visa de la version**. Dans **Mes absences**, A prévoit un relais aujourd’hui pour les échéances et visas. Essayez B, puis enregistrez C. Interrompez ensuite le relais. | Le formulaire signale que B ne peut viser sa propre demande. Pendant le relais, C retrouve le visa et **Présenter le jugement au client** dans **À traiter**. Après interruption et actualisation, le relais disparaît et A conserve les tâches. |

Terminez par un retrait d’accès. B recherche « Bon du transporteur » sans ouvrir le résultat. A retire B du cabinet d’essai. B tente d’ouvrir le résultat, puis actualise. L’accès doit être refusé. Ne supprimez aucun espace partagé pour rejouer la séance.

## Consigner les résultats et reprendre les écarts

Conservez une fiche privée par séance. Notez la date, la révision ou l’empreinte exacte, le mode d’installation, l’architecture, le navigateur, le format d’écran et les rôles. Dupliquez cette ligne pour chaque parcours et le retrait d’accès.

| N° | Pilote et rôle | Observation et trace anonymisée | Résultat pilote | Appréciation du praticien, réserve et date | Anomalie et nouvel essai |
| --- | --- | --- | --- | --- | --- |
| … | … | … | Non testé | En attente | … |

- **Pilote** — Choisissez « réussi », « écart », « bloqué » ou « non testé ». Précisez l’étape, l’attendu, l’observé, l’impact et la fréquence. Un extrait synthétique suffit. Écartez identités réelles, liens, secrets, journaux bruts, pièces et sauvegardes.
- **Praticien** — Relisez les originaux fictifs et productions. Pour chaque parcours, indiquez ce que vous acceptez, les corrections nécessaires ou les points non examinés. Précisez les décisions que vous reprendriez avant toute diffusion, délégation ou exécution.
- **En cas de blocage** — Arrêtez le parcours concerné. Pour un défaut d’accès ou une exposition de données, suivez le [signalement privé](../SECURITY.md). Attribuez chaque écart à un responsable. Après correction, rejouez le cas et son contrôle négatif, puis ajoutez la nouvelle révision, la date et le résultat sans écraser le premier constat.

## Décrire les conditions réelles d’exploitation

Avec l’exploitant et le cabinet, consignez séparément les éléments [à examiner pour l’environnement cible](legal/revue-globale.md#contrôles-communs-et-décisions-avant-tout-dossier-réel). Pour chaque rubrique, indiquez ce qui a été observé, la preuve datée ou « non vérifié », le responsable et les actions restantes.

- Hébergement et lieux de traitement, intervenants, accès aux dossiers, à l’hôte et aux journaux, HTTPS et révocations.
- Flux effectivement activés, dont Euro-Office, messagerie et IA, destinataires, information des personnes, durées et sort des copies.
- Sauvegardes, séparation du kit, dernier exercice de restauration, reprise des retraits d’accès et des suppressions, gestion des incidents.
- Circuit externe de facturation et d’encaissement. La réussite de l’essai ne lève pas le blocage des règlements et provisions hors du cabinet fictif.
