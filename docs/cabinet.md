# Clients, règlements et absences

Ouvrez **Clients et cabinet** dans le menu principal. Toutes les vues respectent l’espace actif et les droits sur chaque dossier. Elles se mettent à jour à l’ouverture, au retour dans la fenêtre et toutes les minutes lorsque la page est visible. **Actualiser le cabinet** permet de vérifier immédiatement un changement. Pour une écriture sensible, Peritumia peut demander de confirmer votre identité.

## Retrouver les dossiers d’un client

Dans **Fiches clients**, recherchez un nom, une référence de dossier ou des coordonnées. La liste distingue les dossiers en cours et les dossiers clos. Elle inclut les dossiers privés du compte connecté et les dossiers partagés auxquels il a accès. Un administrateur ne voit pas les dossiers privés des autres membres.

Ouvrez la fiche pour retrouver les interlocuteurs, les contrats signés, les courriels et messages e-Barreau classés et les échanges de l’espace client. Les échanges restent présentés par dossier. Un message classé peut concerner un tiers. Le titre du dossier, les boutons **Honoraires**, **Suivi client** et **Contrats signés** ramènent au travail d’origine.

**En cas d’homonymie**, comparez d’abord le nom, les coordonnées, le titre et la référence. Chaque dossier commence avec sa propre fiche. Une recherche par nom ne rapproche pas les identités. Ouvrir un dossier ne charge ni les échanges ni les contrats ni les soldes des homonymes.

Pour réunir deux dossiers, un administrateur ouvre la première fiche puis choisit **Rapprocher ou séparer des dossiers**. Sélectionnez le dossier à rattacher, comparez les justificatifs d’identité et confirmez uniquement après vérification. Les dossiers reçoivent un identifiant client commun. Pour corriger une erreur, choisissez le dossier dans **Séparer de cette fiche**, puis confirmez. Un dossier déjà rattaché doit être séparé avant d’être relié à une autre fiche. Ces opérations sont consignées dans chaque dossier concerné. Elles ne changent ni les droits, ni les partages du portail, ni les versements antérieurs. Une modification du nom du client ou de ses coordonnées dissocie le dossier. Actualisez et contrôlez de nouveau l’identité avant de le rattacher.

La fiche ne reprend que les dossiers auxquels la personne connectée a toujours accès. Les administrateurs peuvent cocher les dossiers vérifiés pour calculer leurs totaux. La sélection des totaux est temporaire, le rapprochement des identités persiste. Les autres membres consultent le relevé depuis chaque dossier autorisé.

## Préparer la facturation du cabinet

**Les règlements et provisions sont réservés au cabinet d’essai, sur données fictives.** Dans les autres espaces, préparez les diligences et consultez les éléments déjà présents. Les soldes affichés ne tiennent pas compte des encaissements suivis à l’extérieur. Vérifiez le compte dans le logiciel comptable avant toute relance.

La vue **Facturation** est réservée aux administrateurs. Les montants sont en euros TTC. Filtrez les dossiers par client, titre, référence de facture ou de versement puis choisissez un état. Les totaux portent sur l’ensemble des lignes des dossiers retenus, y compris les dossiers clos.

| Rubrique | Lecture |
| --- | --- |
| À préparer | Diligences réalisées et frais disponibles, reports compris. Les lignes sans montant positif restent à chiffrer. |
| Provisions disponibles | Part des provisions reçues qui reste à imputer. |
| Factures à rattacher | Solde des préfactures validées sans référence de facture externe. Une préfacture intégralement couverte par provision peut avoir un solde nul. |
| Reste à encaisser | Solde des factures rattachées, après déduction des provisions imputées et des versements. |
| Dont en retard | Part du solde précédent dont l’échéance est passée, à la date de Paris. |

Dépliez les lignes d’un dossier pour retrouver le détail. **Ouvrir la préfacturation** mène aux [arbitrages, exports CSV et relances du dossier](questionnaires-prefacturation.md). Le cabinet continue à émettre les factures dans son logiciel de facturation.

### Ventiler un versement

1. Dans le cabinet d’essai, choisissez **Ventiler un règlement** pour accéder aux factures non soldées des dossiers ouverts affichés. **Régler ce dossier** limite la sélection à un seul dossier. Rouvrez tout dossier clos avant d’y enregistrer un versement.
2. Saisissez une référence bancaire unique, la date de réception et le montant du versement. Indiquez uniquement les parts des factures concernées, dans la limite de 500 lignes. Par exemple, pour un versement de 134,51 €, affectez 100 € à une facture puis 34,51 € à l’autre.
3. Vérifiez chaque dossier et le débiteur de chaque facture. Si le client paie lui-même, plusieurs dossiers doivent déjà être rattachés à la même fiche vérifiée. Pour un mandataire, indiquez son nom et la référence du pouvoir vérifié auprès de chaque débiteur, même si un mandat commun les couvre tous. Utilisez uniquement des références fictives et ne recopiez aucune donnée bancaire.
4. Indiquez la référence des instructions du débiteur. À défaut, choisissez **Sans instructions · ordre légal vérifié** et justifiez manuellement l’ordre retenu. Pour plusieurs dettes d’un même débiteur, vérifiez successivement les dettes échues, l’intérêt du débiteur, l’ancienneté puis le prorata à égalité. Contrôlez les pièces et les montants avant de confirmer. Le logiciel ne déduit aucune instruction de l’ordre d’affichage. Voir le [RIN, art. 11.3](https://cnb.avocat.fr/rin/titre-deuxieme-des-activites) et le [Code civil, art. 1342-10](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032035255).
5. Renseignez la référence comptable de rapprochement. Lorsque le reste atteint zéro, confirmez et cliquez sur **Enregistrer le règlement**. Aucun mouvement bancaire ni enregistrement comptable automatique n’est effectué.
6. Retrouvez le versement dans **Règlements** sous chaque facture. Les parts conservent la même référence, y compris en cas de répartition au sein d’un dossier. Chaque export CSV ne présente que la part de sa préfacture.

Le serveur vérifie les habilitations, l’ouverture du dossier, la date, la somme exacte en centimes et le solde de chaque facture. Une référence déjà présente dans un dossier accessible empêche une nouvelle ventilation. Une fois le versement ventilé, sa référence bloque aussi une nouvelle saisie individuelle dès qu’une part est accessible. Les dossiers inaccessibles sont exclus du contrôle. Si une facture a changé entre-temps, aucune affectation du lot n’est enregistrée. Actualisez les soldes avant de recommencer. En cas de réponse interrompue, recherchez d’abord la référence pour vérifier le résultat.

### Corriger une erreur de règlement

Dans **Facturation → Règlements**, l’administrateur choisit **Annuler ce versement**. Contrôlez la liste complète, fournissez le motif et la référence de correction comptable puis confirmez. Une annulation porte sur la totalité du versement, même si la liste a été filtrée. Tous les dossiers doivent être ouverts, accessibles et à jour. L’historique conserve les affectations initiales et la correction datée. Les soldes sont rétablis. Rapprochez la correction dans le logiciel comptable fictif. Utilisez une nouvelle référence pour une nouvelle ventilation, la référence initiale restant réservée.

## Organiser une absence

Dans un cabinet, les administrateurs et les éditeurs peuvent prévoir un relais pour leurs propres tâches.

1. Ouvrez **Mes absences → Prévoir une absence**. Choisissez les dates, incluses selon le calendrier de Paris. Le début peut être aujourd’hui ou un jour ultérieur.
2. Sélectionnez un autre rédacteur habilité. Vérifiez son nom et son adresse. Choisissez les échéances et rappels du dossier, les visas sur les versions Word, ou les deux.
3. Cochez les dossiers ouverts et partagés concernés, dans la limite de 500 par opération. Les deux personnes doivent disposer du droit de rédaction. Un même titulaire ne peut pas prévoir deux relais sur des dates communes pour le même dossier. Un relais circulaire ou en chaîne est refusé pour la même tâche et des dates communes. **Relais circulaire** signale les boucles déjà présentes. Interrompez la délégation concernée et vérifiez la disponibilité du nouveau remplaçant.
4. Après confirmation, retrouvez les périodes prévues et en cours dans **Mes absences**. Les deux membres peuvent **Interrompre** le relais pour un dossier précis.

Pendant la période, le remplaçant voit dans **Vue d’ensemble → À traiter** les échéances ouvertes et les visas éligibles en attente du titulaire, y compris les nouvelles demandes. Il retrouve aussi les rappels programmés et les visas dans **Mes documents**. La date d’échéance peut être postérieure à la fin de l’absence. Le relais couvre les tâches ouvertes pendant cette période. Il exclut les autres responsabilités, dont les obligations contractuelles et les étapes de procédure.

Le titulaire garde ses tâches. Le relais ne transmet aucun accès et ne se propage pas à un second remplaçant. Chaque décision est prise au nom du signataire effectif. Un remplaçant ne peut pas viser sa propre demande ou donner un second visa sur une version qu’il a déjà approuvée. L’historique conserve le nom du relecteur initial et celui du remplaçant.

**Visa sans relais** signale une version que le remplaçant ne peut pas viser. Vérifiez les alertes dans le formulaire avant de confirmer. Les deux personnes retrouvent les alertes dans **Mes absences** et **À traiter** aux actualisations suivantes, y compris pour les nouvelles demandes. Consultez la version, vérifiez les relecteurs proposés puis prévenez le demandeur pour retirer et réattribuer le visa, ou interrompez le relais avant d’en désigner un autre. Vérifiez séparément que la personne sera disponible.

Le rôle de rédacteur est une habilitation technique. Ce relais interne ne donne ni qualité d’avocat, ni mandat de représentation, ni pouvoir de signer un acte. Pour un empêchement temporaire par force majeure, organisez séparément la suppléance avec le bâtonnier selon les [articles 46 à 48 du code de déontologie](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000047774060). Aucun motif médical n’est demandé.

Au terme du relais, les dossiers et les attributions d’origine sont conservés. Une clôture, le passage du dossier en privé ou la perte de l’habilitation de l’une des deux personnes interrompt la délégation. Si le remplaçant perd ses droits, le titulaire voit **Relais interrompu** et les tâches restant à couvrir dans **Mes absences**. Les visas concernés restent signalés dans **À traiter**. Le rétablissement des droits ne réactive pas le relais. Créez une nouvelle délégation pour la période restante. Si le titulaire quitte le cabinet, vérifiez les lignes **À réattribuer** dans [Pilotage](pilotage.md), choisissez un autre responsable pour les échéances et contrôlez les demandes de visa à retirer ou à renouveler.
