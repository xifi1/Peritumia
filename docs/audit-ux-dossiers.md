# Audit UX des dossiers · 12 décembre 2026

L’audit couvre l’accueil connecté, la recherche d’un dossier, la reprise d’une tâche, les rubriques métier et le retour depuis un document. Il repose sur une inspection ergonomique et des essais dans Chrome avec les données fictives de la démo locale.

## Ce qui gênait la reprise du travail

| Priorité | Situation observée | Correction |
| --- | --- | --- |
| Haute | Une fiche affichait les contrôles administratifs, 17 liens et tous les outils à la suite. Les dates du dossier et les travaux récents se trouvaient loin du titre. | La fiche ouvre une synthèse opérationnelle. Chaque groupe donne accès à ses trois premiers éléments et au contenu complet par son titre. Les dates ouvertes les plus proches passent en premier, y compris les retards. |
| Haute | La suppression et la clôture figuraient parmi les premières commandes de la fiche. | La roue dentée et le sommaire mènent à la gestion. Les réglages, les parties et la clôture y sont regroupés. La suppression reste séparée et soumise à confirmation. |
| Haute | La liste des dossiers empilait les contrats, les dates et l’aide juridictionnelle. Sur téléphone, il restait peu de place pour la recherche. | Quatre vues distinctes, un champ de recherche élargi et un filtre qui conserve sa valeur au retour. Le tribunal et le numéro de RG sont aussi recherchés. |
| Moyenne | Il fallait faire défiler l’accueil pour retrouver les dossiers récents. Les lignes d’échéance commençaient toutes par le même libellé. | L’accueil rapproche les tâches des dossiers récents. Chaque ligne affiche d’abord l’objet du travail, puis son dossier et sa date. |
| Moyenne | Le menu latéral pouvait encore recouvrir la liste après un clic. Les nombreux liens débordaient sur plusieurs lignes sur téléphone. | Sur téléphone, le menu se replie après sélection. Sur grand écran, il reste visible et peut se réduire. La barre du dossier reste accessible au défilement. Les outils secondaires sont classés et filtrables dans **Rubriques**. |
| Moyenne | Un raccourci vers une autre rubrique risquait d’ouvrir un écran générique ou de perdre une saisie. | Une date ou une demande place le focus sur la ligne correspondante. Une pièce ou un travail récent s’ouvre directement. Une rubrique visitée conserve son état jusqu’à la sortie du dossier. |

## Mesures comparables

Même navigateur, même compte, trois dossiers fictifs. Le dossier « Atelier des Brumes c. Mobilier Solance » contient notamment six pièces, deux échéances ouvertes, deux demandes de justificatifs et un projet de courrier. La comparaison porte sur la bêta 4 et la nouvelle interface de la bêta 5, avec le même jeu de données fictives.

| Mesure | Bêta 4 | Bêta 5 | Réduction |
| --- | ---: | ---: | ---: |
| Fiche à l’ouverture, écran de 1 440 × 940 | 7 874 px | 937 px | 88 % |
| Fiche à l’ouverture, écran de 768 × 1 024 | 8 249 px | 999 px | 88 % |
| Fiche à l’ouverture, écran de 390 × 844 | 10 707 px | 1 417 px | 87 % |
| Liste des dossiers, écran de 1 440 × 940 | 2 721 px | 473 px | 83 % |
| Liste des dossiers, écran de 390 × 844 | 2 698 px | 751 px | 72 % |
| Requêtes API à l’ouverture du dossier | 14 | 3 | 79 % |

Les hauteurs sont celles du contenu principal des dossiers en pixels CSS, hors barre globale et rappels. Le comptage réseau commence au clic dans la liste et couvre les 700 premières millisecondes après le clic sur la démo locale. Les trois appels restants concernent les échéances, le suivi client et la politique d’accès avec journalisation. Aucun gain de temps de traitement humain n’a été mesuré.

## Parcours à reproduire

1. Dans **Mes dossiers**, chercher « Nantes 26/05847 », ouvrir le résultat puis sélectionner la seconde échéance. Vérifier que la ligne correspondante reçoit le focus.
2. Revenir à la vue d’ensemble et ouvrir une pièce attendue. Vérifier le justificatif sélectionné dans **Suivi client**.
3. Dans **Pièces**, saisir une recherche, passer à **Travaux** puis revenir. Le filtre reste en place. Changer de dossier réinitialise la vue.
4. Dans **Rubriques**, rechercher « references juridiques » et valider avec Entrée. Rouvrir le sommaire et le fermer avec Échap. Le focus revient à son bouton.
5. Ouvrir un projet Word rattaché au dossier, puis **Retour au dossier**. Vérifier que les travaux de ce dossier sont accessibles.
6. Dans l’aperçu, rédiger une question, ouvrir le trombone et ne garder qu’une pièce. Ouvrir **Pièces**, puis **Travailler sur ce dossier**. Vérifier la question, le nom de la seule pièce jointe et l’absence d’envoi automatique.

## Portée de la vérification

Les 19 rubriques ont été ouvertes sur la démo dans Chrome aux largeurs de 320, 390, 768, 861, 1 024, 1 152 et 1 440 px. Aucune page n’a débordé horizontalement dans ces états. Les scénarios automatisés couvrent aussi les rôles, la clôture, le dépôt de pièces, l’éditeur et les contrôles de références.

Les rubriques longues, comme la chronologie, conservent leur défilement interne au parcours. Une saisie non enregistrée peut disparaître en quittant le dossier ou au rechargement. Les essais sur téléphone et tablette utilisent des fenêtres redimensionnées. Les gestes sur appareils physiques, la lecture au lecteur d’écran et les délais de réalisation en cabinet restent à évaluer avec des utilisateurs.
