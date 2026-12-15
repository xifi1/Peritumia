# Revue des interfaces de la bêta 11

Revue locale du 15 décembre 2026 sur la version `0.1.0-beta.11`. Les essais utilisent des identités et dossiers fictifs. L’application installée, son cabinet d’essai, le portail client et le site public avec sa démo ont été examinés séparément.

## Parcours vérifiés et corrections

| Espace | Difficulté observée | Comportement après correction |
| --- | --- | --- |
| Accès au compte | Le mot de passe de connexion restait saisi lors du passage à l’inscription. | Le formulaire garde l’adresse e-mail, remplace le champ du mot de passe et place le curseur dans le premier champ avant la saisie. |
| Accueil, menu et fenêtres | Sur mobile, le menu avait un rôle d’accessibilité invalide. La fermeture d’une fenêtre pouvait faire perdre le repère au clavier. | Le menu annonce son état. Les fenêtres rendent le focus à la commande de départ. Le glissement depuis l’intérieur vers le fond ne ferme plus la fenêtre. |
| Recherche globale et modèles | Une lettre seule ne permettait pas de savoir pourquoi aucun contenu n’apparaissait. Après une réinitialisation, il fallait rejoindre le champ à nouveau. | Le seuil de recherche est indiqué. L’absence de résultat donne accès à la réinitialisation. Le curseur revient dans le champ et le retour depuis un détail rejoint le résultat consulté. |
| Assistant, modèles, sources et documents | Les sélecteurs étaient tronqués à petite largeur. Certains textes secondaires manquaient de contraste. Le titre principal de l’éditeur manquait. | Les contrôles se répartissent sur plusieurs lignes, la saisie reste accessible en paysage et les titres suivent l’ordre de lecture. L’éditeur signale aussi le mode de lecture si Euro-Office est indisponible. |
| Cabinet d’essai | L’interface proposait de configurer un fournisseur d’IA alors que l’envoi est désactivé dans cet espace. | La préparation reste possible. L’assistant et l’éditeur expliquent la limitation et désactivent l’envoi. Les choix de connexion dans les espaces ordinaires sont conservés. |
| Dossiers, cabinet et pilotage | Des actions voisines se touchaient, la confidentialité disparaissait à petite largeur et la sélection de facturation pouvait devenir obsolète. | Les actions de revue sont espacées, l’état de confidentialité reste visible et les rubriques se parcourent avec les flèches. La ventilation signale les montants invalides ou une sélection modifiée. |
| Espace client | Une erreur de dépôt était difficile à rattacher au bon fichier. L’avancement du questionnaire et la confirmation finale étaient peu visibles. | L’erreur accompagne le fichier concerné. Le compteur suit les questions affichées. Après transmission, le focus rejoint la confirmation. |
| Vitrine, catalogue et pages légales | Le menu se décalait à l’ouverture. Des ancres et la remise à zéro du catalogue perdaient la position au clavier. | Le menu reste stable. Les liens directs placent le lecteur sur la rubrique visée. La recherche et les exemples rendent le focus à leur fermeture ou réinitialisation. |
| Mesure d’audience | Le bandeau pouvait masquer le contrôle actif. Il était difficile de le quitter sans choisir. | Le contrôle actif reste visible. Une commande d’accès direct rejoint le bandeau. La croix et Échap dans le bandeau le ferment sans modifier le choix. Le pied de page permet de le rouvrir. |
| Démo publique | La première flèche menait à une suggestion au lieu des résultats. Certains choix disparaissaient en changeant d’onglet. | Les flèches parcourent les résultats. Les demandes de justificatifs sont trouvables. Les choix de clause et de comparaison sont maintenus entre les vues du même exemple. |

## Refaire les vérifications

- Dans Chrome, tester à 320 et 390 px, en paysage à 844 × 390, sur tablette et sur ordinateur jusqu’à 1 440 px. Vérifier la lisibilité, le défilement, les champs longs, les actions principales et les messages d’erreur.
- Dans l’application, ouvrir la recherche avec Ctrl K ou ⌘ K. Essayer une lettre, une requête sans correspondance puis une commande. Fermer avec Échap. Refaire le trajet avec deux fenêtres successives depuis le clausier.
- Dans un dossier fictif, ouvrir **Rubriques**, filtrer puis parcourir la liste au clavier. Contrôler la présence de l’indication de confidentialité, le passage aux pièces et le retour au dossier.
- Sur la vitrine compilée, parcourir les commandes derrière le bandeau au clavier, le fermer sans choisir, puis vérifier les choix explicites et le retrait. Dans la démo, changer une clause, consulter un autre onglet et revenir au premier.
- Sur le portail, essayer un fichier vide puis un justificatif valide. Reprendre un questionnaire, faire apparaître une question conditionnelle et vérifier la confirmation après envoi.

Les contrôles ont porté sur les 19 rubriques dossier, 3 vues du cabinet, 6 vues du pilotage, les 11 parcours de démonstration et les 161 vues des 75 exemples du catalogue. Les parcours ont été rejoués avec Playwright. Les mesures d’accessibilité automatisées avec axe-core ont été ciblées sur des états représentatifs.

## Résultats des contrôles locaux

| Vérification | Résultat |
| --- | --- |
| Application et espace client | 130 scénarios réussis après corrections et reprises ciblées. Le parcours d’invitation a réussi trois fois de suite après correction de la saisie rapide. |
| Vitrine compilée et démo | 30 scénarios réussis, avec simulation locale de la mesure d’audience. |
| Tests unitaires et scripts | 345 tests unitaires et 32 tests de scripts réussis. |
| Livraison | Compilation TypeScript et Vite réussie. Inventaire de licences vérifié. Les 512 fichiers du ZIP embarqué correspondent aux sources. |

Les largeurs simulées dans Chrome ne couvrent pas les différences propres à Safari, Firefox, aux appareils physiques ou aux lecteurs d’écran. Les essais locaux excluent la redirection de production Vercel, le corpus LEGI intégral et les appels réels aux fournisseurs d’IA. Cette revue ne constitue pas un audit de conformité RGAA.
