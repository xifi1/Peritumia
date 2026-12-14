# Onze parcours à essayer dans la bêta 10

[Retour aux guides](README.md)

Ces parcours sont disponibles à partir de la [bêta 10](beta10.md). Travaillez sur une installation d’essai avec des données fictives. Pour chaque échange externe, vérifiez les droits du dossier, le destinataire et la nature des informations transmises.

| Parcours | Point de départ | Contrôle à effectuer |
| --- | --- | --- |
| 1. Négocier une clause | [Word → Négocier les clauses](revue-beta3.md) | Comparer le passage à la position et au repli du cabinet puis vérifier la révision suivie dans le DOCX. |
| 2. Interroger un client | [Premiers contacts et conflits ou Espace client](questionnaires-prefacturation.md) | Reprendre un questionnaire interrompu et décider des réponses à réutiliser dans le courrier. |
| 3. Chercher une décision | [Word → Jurisprudence sur la sélection](recherche-contextuelle.md) | Relire la requête publique, choisir un extrait et en expliquer la portée avant insertion. |
| 4. Déclencher une procédure | [Dossier → Gestion → Automatisations](#déclencher-une-procédure) | Définir un événement et un responsable, puis vérifier l’ouverture de la première étape. |
| 5. Préparer les honoraires | [Honoraires → Préfacturation et règlements](questionnaires-prefacturation.md) | Arbitrer, exporter, rattacher une facture puis rapprocher un règlement. |
| 6. Comparer les contrats | [Contrats signés → Comparer les contrats et avenants](suivi-contrats.md) | Ouvrir les sources divergentes et motiver le choix du passage retenu. |
| 7. Rechercher une situation | [Recherche dans l’espace](recherche-contextuelle.md) | Activer la recherche sémantique locale et contrôler les extraits sur les pièces. |
| 8. Consulter la messagerie et l’agenda | [Mes dossiers → Classer un message](#messagerie-et-agenda) ou Échéances du dossier | Examiner un courriel avant classement et une date externe avant confirmation. |
| 9. Signer un document | [Espace client → Demander une signature](espace-client.md) | Vérifier le PDF, puis conserver le document et sa preuve détachée. L’identité est déclarative. |
| 10. Citer une publication | [Sources juridiques → BOFiP, EUR-Lex et régulateurs](recherche-contextuelle.md) | Confirmer les termes publics et relire le texte officiel avec sa provenance. |
| 11. Programmer un agent | [Gestion → Automatisations → Créer un agent](#programmer-un-agent) | Choisir le contrôle, la consigne et la fréquence, puis exploiter le rapport. |

## Déclencher une procédure

1. Dans **Gestion → Procédures**, choisissez ou créez le modèle du cabinet. Dans **Automatisations**, créez un agent pour ce dossier.
2. Choisissez par exemple **Justificatifs reçus**, indiquez « facture » et conservez **À chaque nouveau résultat**. Pour attendre un dossier complet, choisissez **Toutes les pièces demandées sont reçues**. Cette condition suppose au moins une demande.
3. Dans **Suite à donner**, sélectionnez le modèle et le responsable. Par défaut, le rapport propose de lancer la procédure. L’option de démarrage automatique lui attribue toutes les étapes à l’arrivée de nouveaux résultats. La première étape devient disponible. Les décisions, validations, créations de projets et transmissions nécessitent toujours une intervention.
4. Activez l’agent. Acceptez une nouvelle pièce dans le suivi client, puis actualisez après le prochain contrôle. Ouvrez **Voir les procédures** pour poursuivre. La liste présente à l’activation ou à la reprise sert de point de départ. Le contrôle automatique regroupe les nouveautés d’un même passage. Il ne relance pas une procédure à chaque passage à résultats inchangés.

Le serveur vérifie l’accès du créateur, la version du modèle et le responsable. Une clôture suspend les contrôles. En cas de suspension, vérifiez les droits et corrigez la règle avant de reprendre. Le retrait du cabinet ou le passage au rôle lecteur supprime les agents personnels de cet espace. Supprimer une règle laisse les procédures déjà lancées dans le dossier.

## Programmer un agent

Chaque membre disposant du droit de rédaction peut créer jusqu’à 20 agents personnels par dossier. Les contrôles portent sur les pièces, les situations juridiques locales, les justificatifs reçus ou manquants, ou les échéances non traitées. Le filtre littéral accepte plusieurs expressions séparées par une virgule. Pour les situations juridiques, décrivez un fait en langage courant. Les rapprochements proposés par le moteur local demandent une relecture.

La consigne figure en tête du rapport. Les champs `{{client}}`, `{{dossier}}`, `{{reference}}` et `{{nombre}}` sont remplacés lors du contrôle. Exemple de consigne pour un suivi de livraison « Comparer les {{nombre}} pièces avec le bon signé et signaler les réserves. » Les contrôles programmés appliquent les critères configurés localement. Un raisonnement libre avec le modèle choisi nécessite **Préparer une analyse avec l’assistant**, puis une vérification et un envoi volontaires.

Le serveur examine les programmations environ toutes les minutes, par lots. Les passages quotidiens et hebdomadaires sont espacés de 24 heures ou de sept jours. Le serveur doit être en fonctionnement. Après une interruption, le prochain passage dû reprend sur l’état actuel du dossier. Ce suivi ne garantit pas de délai de notification.

**Analyser maintenant** établit un rapport sur les éléments présents sans démarrage automatique de procédure. Le dernier rapport affiche jusqu’à 40 résultats. L’historique conserve les 12 dernières opérations. Utilisez **Créer un projet de note** pour garder une version dans les travaux du dossier avant de modifier la règle. Les droits habituels du dossier s’appliquent alors à ce document. L’accueil signale les rapports à lire.

## Messagerie et agenda

Les connecteurs sont désactivés tant que l’exploitant ne les configure pas. Pour Docker, renseignez les variables dans le fichier d’environnement de l’installation et recréez le service applicatif. Pour un lancement depuis les sources, utilisez le fichier d’environnement du serveur et redémarrez-le. Les deux variables sont facultatives et indépendantes.

### IMAP

Définissez `PERITUMIA_IMAP_HOSTS` avec une liste de noms de serveurs de confiance séparés par des virgules, par exemple `imap.cabinet.example`. Seuls les noms exacts sont admis. Le serveur doit accepter IMAP sur TLS, port 993, avec certificat valide et authentification par identifiant et mot de passe d’application. Le connecteur utilise [EXAMINE et BODY.PEEK](https://www.rfc-editor.org/rfc/rfc9051.html) pour consulter le dossier sans marquer les messages comme lus. L’identifiant, le nom du dossier et le secret doivent utiliser des caractères ASCII imprimables. Pour un compte Microsoft qui exige OAuth, utilisez le connecteur Microsoft.

Dans **Mes dossiers → Classer un message → Depuis une boîte IMAP ou Outlook**, choisissez le serveur et le dossier à examiner, par exemple `INBOX`. Le secret est exclu de la sauvegarde automatique. Une fois la connexion vérifiée, les identifiants sont chiffrés sur le serveur et associés au membre et à l’espace actifs.

### Microsoft 365 et Outlook

1. Enregistrez une application cliente publique dans Microsoft Entra, autorisez le [flux par code d’appareil](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-device-code) et configurez les autorisations déléguées nécessaires. Renseignez uniquement l’identifiant public de l’application dans `PERITUMIA_MICROSOFT_CLIENT_ID`. Le connecteur utilise le point d’entrée Microsoft `common`. Les politiques du locataire peuvent nécessiter un accord administrateur ou interdire ce flux.
2. Dans **Classer un message** ou **Échéances du dossier → Comparer avec l’agenda Outlook**, choisissez la lecture des courriels (`Mail.Read`), le calendrier (`Calendars.ReadWrite`) ou les deux. L’accès renouvelable utilise `offline_access`. Vérifiez les permissions sur la page Microsoft avant de saisir le code de votre propre session. Revenez dans Peritumia et cliquez sur **Vérifier la connexion**.
3. La messagerie charge au maximum les 20 derniers en-têtes du dossier. **Examiner ce message** récupère le [message au format MIME](https://learn.microsoft.com/en-us/graph/api/message-get?view=graph-rest-1.0), limité à 20 Mo. Contrôlez le dossier proposé et les pièces jointes. Le classement nécessite votre confirmation. Aucun message n’est envoyé par ces connecteurs.
4. **Consulter les rendez-vous** lit les [événements du calendrier](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) depuis la veille et jusqu’à 90 jours, dans la limite de 100 événements. Les heures sont demandées dans le fuseau de Paris. Vérifiez le jour sur une pièce source et confirmez l’échéance. Un changement ultérieur est proposé à la relecture. Le rapprochement utilise une empreinte de l’[identifiant du calendrier](https://learn.microsoft.com/en-us/graph/api/calendar-get?view=graph-rest-1.0) et un identifiant dérivé de l’événement. Les copies sont séparées si vous changez de calendrier.
5. Pour une échéance personnelle exportable, **Copier la date** [crée un événement privé](https://learn.microsoft.com/en-us/graph/api/user-post-events?view=graph-rest-1.0) sur la journée avec un repère technique. Le titre du dossier, les noms et les pièces restent sur votre installation. La copie est ponctuelle. L’[abonnement iCalendar](beta4.md) reste disponible pour la consultation depuis Outlook ou Google Agenda.

**Déconnecter** retire les secrets de Peritumia. Vérifiez aussi les consentements côté fournisseur. Les messages classés et les événements déjà copiés sont conservés. Les imports de fichiers existants restent disponibles sans connexion. Aucune liaison directe au RPVA n’a été ajoutée.
