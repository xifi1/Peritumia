# Peritumia 0.1.0-beta.4 — Intelligence du dossier et stratégie juridique

Cette préversion regroupe douze évolutions et quatre connecteurs juridiques et économiques. Commencez par un dossier fictif. La relecture d’un professionnel reste nécessaire avant d’utiliser un résultat dans un acte.

## Les douze parcours

| Fonction | Premier essai | Repère de vérification |
| --- | --- | --- |
| 1. Graphe des faits | Ouvrez **Explorer le dossier → Graphe des faits** et passez d’une partie à une pièce. | Distinguez les relations déclarées des rapprochements proposés. |
| 2. Contradictions | Comparez deux dates de livraison ou deux préavis. | Relisez les deux extraits et consignez votre conclusion. |
| 3. Synthèse | Mémorisez une lecture, ajoutez un fait et actualisez l’analyse. | Retrouvez la rubrique qui a changé et les échéances ouvertes. |
| 4. Contre-arguments | Rattachez plusieurs preuves et décisions à un moyen des conclusions adverses. | Relisez et validez les réponses avant de préparer le projet Word. |
| 5. Tableau de jurisprudence | Dans **Références juridiques**, sélectionnez des décisions Judilibre. | Contrôlez les extraits et distinguez les montants demandés des montants accordés avant l’export. |
| 6. Contrôle avant visa | Dans **Mes documents → Historique**, ouvrez une version citant un article ou une décision. | Distinguez le texte cité, son auteur et sa portée. Relisez les changements de la version suivante. |
| 7. Avocat adverse | Choisissez un moyen ou un passage à mettre à l’épreuve. | Traitez les objections, pièces manquantes et questions d’audience. |
| 8. Veille périodique | Dans **Références juridiques**, activez uniquement les contrôles voulus. | Examinez et attribuez les alertes dans le dossier ou depuis l’accueil. |
| 9. Recherche globale | Utilisez **Tout l’espace**, ⌘ K ou Ctrl K. | Filtrez les résultats et rouvrez le passage de la pièce. |
| 10. Ouverture depuis un document | Dans **Nouveau dossier**, choisissez **Préremplir depuis un document**. | Corrigez la fiche, confirmez les dates, rattachez les entreprises et vérifiez les conflits. |
| 11. Courriels et agenda | Dans **Mes dossiers**, choisissez **Classer un message**. | Vérifiez la destination et le texte du message puis confirmez une échéance. |
| 12. Espace client | Dans le suivi client, publiez une sélection pour une durée limitée. | Ouvrez le lien dans une session séparée, testez le code, la confirmation et la révocation. |

Les guides [analyse du dossier](analyse-dossier.md), [jurisprudence, visas et veilles](veille-beta4.md) et [espace client](espace-client.md) détaillent les traitements, les permissions et les limites.

## Recherche dans l’espace

Les résultats portent sur les dossiers accessibles, les pièces et leurs pages, les messages classés et leurs aperçus, les documents Word, les conversations accessibles en rédaction, les clauses publiées, les décisions du tableau et des veilles et les extraits autorisés de la mémoire. Les brouillons non enregistrés et les conversations temporaires restent hors de la recherche. Pour le texte des documents Word, c’est la représentation HTML disponible sur le serveur qui est examinée.

Le mode élargi accepte des correspondances partielles et utilise un lexique français de termes voisins. Un rapprochement lexical ne constitue pas une interprétation juridique. Essayez « rupture contrat », puis « résiliation convention ». La recherche porte sur vingt termes utiles au maximum, sans index externe ni appel IA. La réponse signale une recherche partielle lorsque le budget de 24 millions de caractères ou la limite des extraits de la mémoire est atteint. Restreignez alors la catégorie.

## Du premier document aux pièces attendues

Déposez un PDF, un fichier DOCX, TXT ou Markdown de 20 Mo au plus. Les propositions reposent sur le texte extrait, la présentation des noms, les libellés, les numéros et les dates. Utilisez un document avec du texte lisible. Vérifiez la qualité des scans. L’outil ne déduit aucun délai de procédure et ne détermine pas qui vous mandate. Il permet d’inverser les parties proposées. Contrôlez les coordonnées, le numéro RG et la juridiction.

La création confirme le texte extrait comme première pièce, les dates cochées comme échéances personnelles et les pièces citées cochées comme justificatifs attendus. Conservez le fichier original. Les 40 premières dates distinctes repérées et 30 intitulés de pièces au maximum sont proposés. Recherchez explicitement chaque entreprise et contrôlez le SIREN avant de valider son rattachement.

## Du courriel à l’échéance

Déposez un courriel .eml ou un ZIP e-Barreau dans **Classer un message**. Le rapprochement repose sur les dossiers actifs accessibles, la référence, le numéro RG, le client et l’intitulé. Choisissez toujours la destination. Le serveur conserve l’original et les pièces jointes. Les cases déterminent les éléments qui apparaîtront au bordereau. Seul un message inscrit comme pièce peut servir de source à une nouvelle échéance depuis cet écran. La détection utilise l’objet et les 2 400 premiers caractères du corps du courriel ou le texte extrait du PDF du message e-Barreau. Vérifiez les dates et les pièces jointes dans leur contexte. Relisez la trame de réponse avant de la copier ou de la reprendre dans l’assistant. Aucun courriel ne part automatiquement.

Le fichier iCalendar contient les jours des échéances actives exportables, le repère visible dans l’échéancier et des identifiants techniques. L’import crée une copie ponctuelle. En mode serveur HTTPS, un rédacteur peut aussi créer un abonnement de 90 jours limité à ses propres échéances. Ajoutez son URL dans [Outlook](https://support.microsoft.com/en-au/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web) ou [Google Agenda](https://support.google.com/calendar/answer/37100?hl=fr) si votre configuration autorise les agendas externes accessibles par lien. Les modifications circulent de Peritumia vers l’agenda. Le fournisseur choisit le rythme d’actualisation. Gardez Peritumia comme échéancier de référence.

Toute personne disposant de cette URL peut lire les dates jusqu’à révocation ou expiration. Excluez les chemins /agenda/ des journaux des mandataires. La révocation coupe les lectures futures, les copies antérieures peuvent subsister chez les destinataires.

## Connexions et activation

- [Judilibre](judilibre-connexion.md) utilise les accès PISTE du cabinet. Séparez essais et production. Les statistiques concernent uniquement l’échantillon relu.
- [Recherche d’entreprises et BODACC](entreprises.md) s’utilisent sans clé. [L’INPI](inpi.md) nécessite les accès DATA INPI autorisés pour consulter et classer des documents publics.
- Openlegi reste la connexion Légifrance. Une veille périodique active autorise des appels au service choisi, même après déconnexion. Les veilles Judilibre et BODACC examinent la première page à chaque cycle. La consultation manuelle des pages suivantes reste utile.
- La préparation locale et l’envoi à l’assistant sont deux actions distinctes. Les analyses de fond avec IA dépendent du fournisseur configuré et d’une confirmation de l’utilisateur. Le projet ne change pas le mode de facturation choisi.
- Le serveur du cabinet doit être joignable par le destinataire pour un accès distant au portail. Transmettez le code par un canal distinct et contrôlez le contenu du document Word, y compris les commentaires et les révisions.

## Mise à niveau

Sauvegardez la base, les documents, la clé de chiffrement et la configuration avant la mise à niveau. Vérifiez la sauvegarde et conservez les sources de la version précédente. Les tables supplémentaires sont créées au premier lancement. Les veilles et le partage par lien restent désactivés tant qu’ils n’ont pas été explicitement configurés. En cas de retour arrière, restaurez la sauvegarde antérieure dans des volumes vides avec les sources correspondantes. Consultez la notice LISEZ-MOI.txt de l’archive légère, [l’installation locale](installation.md), [le mode serveur](serveur-cabinet.md) et la [notice sur les données](privacy.md).
