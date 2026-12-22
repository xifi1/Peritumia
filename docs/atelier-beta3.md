# Révision, mémoire du cabinet et suivi du temps

## Réviser dans Euro-Office

Dans l’assistant de rédaction, **Réviser des passages** permet de choisir jusqu’à 20 paragraphes, de les filtrer puis de les corriger à la main ou de demander une proposition. La demande reprend l’aperçu habituel avant envoi, les règles du dossier et le masquage des noms. Pour les paragraphes, seuls les textes cochés et leurs numéros figurent dans le bloc du document. Vérifiez également les autres blocs dans l’aperçu.

1. Après la réponse, rétablissez les noms si nécessaire et choisissez **Comparer avant et après**.
2. Relisez chaque original et modifiez le texte proposé si besoin. Vous pouvez aussi partir d’une sélection unique dans Word et d’une instruction ordinaire.
3. **Accepter** remplace le passage dans Word. **Refuser** laisse le document intact. Le suivi Word est coché par défaut. Le décocher laisse en vigueur un suivi déjà actif dans Word.
4. **Enregistrer la version** utilise le circuit habituel d’enregistrement. L’historique conserve la version précédente. Une modification suivie reste à examiner dans Word avant diffusion.

Si vous quittez le document pendant une demande, l’assistant annule l’attente et ignore toute réponse tardive, même si vous rouvrez le même document. L’annulation ne rappelle pas les données déjà transmises. Les avertissements de l’application restent visibles à la relecture et sont exclus du texte inséré.

**Modifications suivies.** Dans la liste des passages, l’assistant indique les paragraphes révisés et présente la version proposée, en conservant les ajouts et en écartant les suppressions. Relisez cette version dans l’aperçu. Si Word ne permet pas de distinguer les deux versions de façon fiable, la demande est bloquée avant l’envoi. Pour travailler sur le document entier ou remplacer un passage encore marqué, acceptez ou refusez d’abord les modifications concernées dans Word. Désactiver le suivi laisse les marques existantes en place.

Le connecteur vérifie l’identité interne du paragraphe, sa position, son texte et la sélection exacte au moment du remplacement. Après un collage, si les positions de Word ne correspondent plus aux caractères visibles, le connecteur recherche une occurrence unique dans ce même paragraphe. Une réponse incomplète ou contenant des identifiants inattendus conserve les originaux et permet une correction manuelle. Si le texte a changé, recommencez depuis la nouvelle version. En cas de sélection ambiguë, cochez les paragraphes dans la liste.

Les remplacements portent sur une ligne de texte, jusqu’à 8 000 caractères par passage. Les sauts internes, les tabulations et les objets complexes demandent une vérification manuelle. Vérifiez la mise en forme après chaque remplacement. Le contrôle de cohérence lit les commentaires accessibles dans l’éditeur. Pour compter les marques de révision dans le fichier, ouvrez la version enregistrée depuis l’historique.

## Alimenter la mémoire du cabinet

Un administrateur ouvre **Mes documents**, l’historique d’un document rattaché à un dossier, puis **Ajouter un extrait à la mémoire**. Il sélectionne une citation exacte de 8 à 4 000 caractères, lui donne un titre générique et choisit ses mots-clés. Pour un texte court, le document entier est proposé dès l’ouverture.

Le serveur vérifie la provenance et prépare l’aperçu. Le nom complet du client, la référence du dossier et certains formats de coordonnées sont masqués. Ajoutez les autres noms et détails sensibles, un par ligne. Le masquage automatique peut manquer une variante, une adresse ou un élément de contexte. La personne qui valide doit vérifier le fond et l’anonymisation du titre, des mots-clés et du texte. Le serveur compare une seconde fois le résultat avec l’aperçu confirmé avant publication.

- La mémoire conserve la version masquée et les références à la source. Le passage brut et la liste des termes à masquer ne sont pas dupliqués dans la table des extraits.
- Chaque consultation et réutilisation exige encore l’accès au dossier et à la version source ainsi que le droit d’export. La publication et la réutilisation respectent le double visa lorsqu’il est activé. Une demande de visa en attente ou un retour pour corrections suspend la diffusion.
- Depuis **Mémoire du cabinet**, recherchez les mots sans vous soucier des accents ou des majuscules. Ouvrez la version source, copiez un extrait ou insérez-le à la fin du document depuis l’éditeur.
- Un administrateur peut confirmer le retrait d’un extrait. La suppression de la source supprime aussi l’entrée. Le retrait laisse intactes les copies déjà effectuées.

## Chronométrer une diligence et surveiller le budget

Dans **Honoraires du dossier**, un administrateur peut définir le budget TTC et les tarifs horaires par collaborateur. Dans un dossier privé, le rédacteur propriétaire peut aussi gérer ces paramètres. Un champ vide laisse le montant à renseigner. Les tarifs enregistrés s’appliquent aux validations suivantes.

**Démarrer un minuteur** suggère des libellés à partir des documents et pièces récents accessibles dans le dossier. Choisissez ou corrigez le libellé, puis lancez le minuteur. Chaque utilisateur dispose d’un minuteur par espace. Le compteur reste disponible pendant la navigation et après rechargement.

Le navigateur signale l’activité pendant le chronométrage sans enregistrer le contenu des touches ni les coordonnées des clics. Le serveur plafonne le temps à cinq minutes après la dernière activité reçue. Le travail hors de l’application ou dans certaines fenêtres de Word peut donc entraîner une pause. Vérifiez la durée à la reprise.

- **Mettre en pause et vérifier** propose une date, un libellé et une durée arrondie à la minute, avec un minimum d’une minute. Ajustez-les et renseignez le tarif si nécessaire. Une ligne couvre au maximum 24 heures.
- **Valider et ajouter au relevé** crée une diligence chiffrée et ferme le minuteur en une seule transaction. Le nom du collaborateur, le temps retenu et le tarif figurent sur le relevé. Un changement concurrent du tarif ou du relevé impose une nouvelle vérification.
- Le budget additionne les diligences chiffrées. Les provisions et les suppléments proposés ou convenus restent distincts. Les alertes apparaissent à 80 %, à 100 % et au-delà, avec un avertissement avant un dépassement prévisible.
- L’abandon demande confirmation et ne crée aucune ligne. Aucune facture ni communication au client n’est déclenchée.

## Vérifications reproductibles

Les tests utilisent des comptes et des documents fictifs. L’essai IA intercepte la réponse dans le navigateur. Les deux parcours Word exigent un serveur Euro-Office de test opérationnel.

```sh
node --import tsx --test tests/workshop.test.ts tests/matter-fees.test.ts
CLAUSE_OFFICE_TEST=1 npm run test:e2e -- tests/e2e/workshop.spec.ts tests/e2e/matter-fees.spec.ts tests/e2e/clauses.spec.ts
```
