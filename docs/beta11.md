# Bêta 11 · Derniers essais avant la RC

Cette version de travail se construit depuis les sources **0.1.0-beta.11**. Utilisez des données fictives. L’image sélectionnée avec `--docker-hub` reste celle de la [bêta 10.2](beta10.md).

Avant la mise à jour, consultez la [revue globale et les conséquences sur les liens existants](legal/revue-globale.md). La [revue juridique](legal/revue-beta11.md) décrit les constats du premier lot. Consultez le [suivi des douze corrections](legal/suivi-beta11.md) pour cette révision. La saisie des versements d’honoraires et provisions est réservée à l’espace fictif. Pour les autres dossiers, les soldes ne tiennent pas compte des encaissements suivis à l’extérieur.

La [revue des interfaces de la bêta 11](design/revue-ui-ux-beta11.md) détaille les corrections de navigation, de lisibilité et d’accès au clavier dans l’application, le portail client, la vitrine et la démo.

## Essayer la bêta sur un poste vierge

Avec Docker démarré et les [prérequis](installation.md#prérequis) réunis, ouvrez un terminal à la racine des sources. Lancez une seule commande.

```sh
./scripts/peritumia.sh install
```

Le lanceur vérifie Docker, prépare une configuration locale et construit les services. Le premier démarrage nécessite une connexion pour télécharger les dépendances. Conservez le kit de secours hors ligne, séparément des sauvegardes. Ouvrez [Peritumia](http://127.0.0.1:8090/app), créez un compte puis choisissez **Essayer avec des dossiers fictifs**. Cette option est aussi disponible dans **Paramètres → Compte & équipe** pour les membres autorisés à écrire sur une installation locale.

Le **Cabinet des Alizés** est un espace distinct. Les modifications restent enregistrées sur l’installation. Le parcours fonctionne sans clé IA. Dans **Mon compte → Espace actif**, retrouvez votre espace habituel. **Reprendre l’essai** rouvre les mêmes dossiers sans les recréer. Consultez le [guide de l’essai partagé et de sa suppression](premiers-pas.md#découvrir-le-cabinet-fictif). Pour arrêter les services et garder les données, lancez `./scripts/peritumia.sh stop`. Pour les redémarrer, utilisez `./scripts/peritumia.sh up`.

## Suivre le dossier de l’Atelier des Brumes

1. Sur l’accueil, choisissez **Vérifier la date de livraison**. Dans **Impact d’une pièce**, analysez le bon du transporteur. Comparez le 16 novembre 2025 avec le 20 novembre indiqué dans les conclusions adverses. Relisez les extraits avant de retenir un fait.
2. Dans **Contrôle contradictoire**, examinez le projet de conclusions. Retrouvez le renvoi à la pièce nº 101, absente du dossier. Consignez une correction et créez une réserve pour la passation.
3. Dans ce dossier, ouvrez la recherche avec **⌘ K** ou **Ctrl K**, tapez `>jugement` et validez. Rapprochez la demande adverse de 6 000 € du montant de 4 500 € accordé dans le dispositif. Vérifiez le sens de la condamnation avant de créer l’obligation puis de préparer le courrier Word.
4. Dans **Analyse → Jurisprudence du cabinet**, préparez une fiche à partir de la demande vérifiée. Relisez les informations à masquer et le retour d’expérience avant publication interne. Retrouvez la fiche depuis le dossier de maintenance avec un compte habilité.
5. Avec `>clients`, ouvrez une fiche de l’Atelier des Brumes. Après comparaison des identités, utilisez **Rapprocher ou séparer des dossiers** pour relier les deux dossiers fictifs. Avec `>facturation`, ouvrez **Ventiler un règlement**. Par exemple, répartissez un versement fictif de 500 € entre **FAC-ESSAI-01** (360 €) et **FAC-ESSAI-02** (140 €). Indiquez le client payeur, ses instructions et une référence comptable d’essai. Après confirmation, le solde de la seconde facture doit être de **100 €**.

## Les douze nouveautés

| Parcours | Ce que vous pouvez vérifier |
| --- | --- |
| [Lecture du jugement](analyse-dossier.md#analyser-un-jugement-et-préparer-le-courrier-au-client) | Relier chaque demande au dispositif, aux montants, à l’exécution et au projet de courrier. |
| [Facturation du cabinet](cabinet.md#préparer-la-facturation-du-cabinet) | Suivre les diligences, provisions et impayés, puis ventiler un versement fictif dans le cabinet d’essai. Votre logiciel de facturation continue d’émettre les factures. |
| [Import d’une arborescence](import-et-commentaires.md#importer-une-arborescence) | Contrôler le classement, le chemin relatif et les doublons des PDF, DOCX, TXT et MD avant import. |
| [Relecture à plusieurs](import-et-commentaires.md) | Commenter un extrait enregistré, mentionner un collègue et résoudre le fil. Les commentaires internes restent hors des exports Word et PDF. |
| [Fiches clients](cabinet.md#retrouver-les-dossiers-dun-client) | Retrouver les échanges, contrats et dossiers accessibles. Vérifier les homonymes avant tout cumul. |
| [Relais pendant une absence](cabinet.md#organiser-une-absence) | Confier des échéances et visas Word à un collègue déjà habilité, pour une période définie. |
| [Impact d’une pièce](analyse-dossier.md#mesurer-limpact-dune-nouvelle-pièce) | Repérer les faits, réponses et paragraphes à relire après un nouvel import. |
| [Contrôle contradictoire](analyse-dossier.md#contrôler-un-projet-décritures) | Revoir les références, les écarts et les arguments sans réponse repérée. |
| [Jurisprudence interne](analyse-dossier.md#retrouver-la-jurisprudence-du-cabinet) | Retrouver une décision, un argument et un retour validés, selon les droits sur le dossier source. |
| [Cabinet fictif](premiers-pas.md) | Reprendre deux dossiers modifiables, cinq pièces et un projet sans configurer de fournisseur IA. |
| Commandes rapides | Dans la recherche, tapez `>` pour les seules commandes, choisissez un dossier, puis utilisez les flèches et Entrée. Échap ferme la fenêtre. |
| [Installation et diagnostic](installation.md#installation-locale-de-la-bêta-11) | Lancer une installation vierge avec `install` et contrôler le poste ou les services avec `doctor`. |

Les rapprochements de texte sont locaux et partiels. Une ressemblance peut être trompeuse et une absence de signalement ne garantit rien. Vérifiez les originaux, les parties, les dates et les montants avant toute validation. Le parcours d’essai n’envoie aucun courrier et n’exécute aucun virement.

## Avant de changer de version

Sur une installation existante, fermez les documents et suspendez les modifications. Depuis l’ancienne version, [sauvegardez et vérifiez la restauration](beta10.md#avant-de-changer-de-version). Conservez les sources et la configuration privée de la version précédente pour pouvoir y revenir. Gardez le kit de secours séparément. Pour une base de la bêta 5, commencez par la [migration](installation.md#migrer-depuis-la-bêta-5).

Pour évaluer cette bêta sur une copie, utilisez un répertoire, un projet Compose et des ports distincts. Suivez la [restauration dans une installation neuve](installation.md#restaurer-dans-une-installation-neuve) avec `init` sans option, puis `restore` **avant le premier démarrage**. La commande `install` démarre immédiatement une installation vierge. Elle ne convient ni à une restauration ni à une mise à niveau. Pour le serveur HTTPS, conservez la [procédure du cabinet](serveur-cabinet.md).
