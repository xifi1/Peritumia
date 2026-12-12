# Données et confidentialité

Mise à jour du 12 décembre 2026 pour les procédures et les contrôles d’accès par dossier. Ce document décrit le comportement du pilote ; chaque exploitant doit définir les finalités, accès, durées et contrats adaptés à son installation. La notice du site public ne remplace pas celle d’un cabinet.

## Site public

Le site Vercel est statique : aucun compte, dossier, document juridique ou secret d’accès n’y est demandé. Les polices et captures fictives sont servies avec le site. L’hébergement traite les requêtes réseau nécessaires à sa consultation.

Vercel Analytics est réservé au build `public-site`. Son module et son script ne sont chargés qu’après consentement. Accepter et refuser ont la même présentation ; le choix expire après 180 jours. Le pied de page permet de le modifier ou de le retirer. Une absence de choix, un choix expiré ou un stockage inaccessible désactive la mesure. Un retrait bloque les prochains événements ; un rechargement retire le SDK déjà chargé. Si le navigateur refuse d’enregistrer le retrait, la mesure est bloquée sur la page et un message demande d’effacer les données du site pour retirer aussi l’accord précédemment mémorisé.

Seules les pages `/`, `/mentions-legales`, `/confidentialite` et `/licence` peuvent produire une vue Analytics. Les paramètres et fragments d’URL sont retirés ; les événements personnalisés et chemins applicatifs sont rejetés. Le navigateur et Vercel peuvent néanmoins traiter des informations réseau, de provenance et d’appareil : cette protection n’est pas une promesse d’anonymat absolu.

Le contrôle de publication vérifie que le script Analytics du déploiement se charge après acceptation. Un parcours mobile utilise un script de test qui émet une vue après l’accord. Le test intercepte cette requête, vérifie l’adresse de la page, puis contrôle qu’aucune autre vue ne part après le retrait. Ces essais n’ajoutent aucune visite aux statistiques.

Les e-mails reçus à **admin@peritumia.fr** sont conservés **un an**, selon la durée confirmée par l’éditeur. Celui-ci a confirmé avoir communiqué son identité complète, son adresse et son téléphone à Vercel ; ces coordonnées privées ne sont pas copiées dans le dépôt. Les éléments de conservation Vercel et les sources sont suivis dans [la préparation légale](legal/publication.md).

## Installation personnelle ou cabinet

| Données | Destination et usage | Conservation et limites |
| --- | --- | --- |
| Comptes, rôles, dossiers, pièces extraites, conversations enregistrées, documents et versions | SQLite dans le volume de l’exploitant ; autorisations côté serveur | Pas de purge automatique selon une durée. Suppression par l’exploitant ; copies de sauvegarde et caches à traiter séparément. |
| Mots de passe | Serveur local, hachage scrypt avec sel | Jusqu’à modification ou suppression du compte ; jamais stockés en clair par l’application. |
| Clés IA et connexion MCP Openlegi | Chiffrement AES-GCM par espace ; utilisation côté serveur | Jusqu’au remplacement ou retrait. La clé maîtresse est sur l’hôte : la sauvegarder avec la base et protéger les deux. |
| Compte ChatGPT connecté | OpenAI authentifie le membre et recueille son accord pour l’usage du forfait. Peritumia chiffre les identifiants du compte et les jetons OAuth dans SQLite, pour ce membre et cet espace. | Le membre peut déconnecter son compte dans Peritumia et gérer l’autorisation dans ChatGPT. Le retrait du cabinet ou le passage au rôle lecteur efface aussi les identifiants locaux de cet espace. |
| Session de connexion | Cookie `pt_auth`, HttpOnly, SameSite Strict, Secure en mode serveur. L’état est conservé en mémoire. | Expiration après 4 h d’inactivité ou 12 h depuis la connexion. La déconnexion et le redémarrage invalident la session. |
| Invitations | Lien envoyé par SMTP en mode serveur, à transmettre manuellement en mode local sans SMTP | Validité de 7 jours, usage unique et révocation possible. Ne pas publier le lien. |
| Règles et journal du dossier | Les membres autorisés peuvent consulter les règles. Le responsable du dossier privé ou un administrateur ayant accès au dossier peut consulter les 100 derniers événements, avec membre, date et action. | Le journal est conservé dans SQLite jusqu’à la suppression du dossier. Il couvre notamment l’ouverture dans l’application, les confirmations IA et les autorisations d’export. |
| Procédures, tableaux et extraits | Les modèles de procédure sont partagés dans l’espace. Les étapes attribuées, décisions, notes et extraits validés sont enregistrés sur le serveur. La recherche d’extraits vérifie les droits sur les sources. | Nettoyer les champs libres et les noms avant de réutiliser un extrait. Les copies insérées et les fichiers déjà remis conservent leur contenu. |
| Minuteur | Le serveur conserve le minuteur par personne et par espace, ses temps d’activité et le dossier concerné. Le relevé du dossier reçoit les diligences confirmées. | Le minuteur est retiré après abandon ou validation. Les montants, tarifs et budgets du dossier persistent dans la base. |
| Édition Word | Le navigateur et le serveur Peritumia communiquent avec l’instance Euro-Office configurée, qui reçoit le document complet. | Les liens de lecture expirent après 4 h d’inactivité et au plus tard après 12 h. La clôture confirmée par l’éditeur bloque la lecture immédiatement. Les derniers retours signés disposent de 30 secondes. Euro-Office gère ses propres caches. |
| Requêtes IA | Fournisseur choisi : OpenAI, Anthropic, Mistral, Ollama ou Open WebUI | Question, historique utile, extraits et résultats d’outils selon la demande. Conservation régie par le fournisseur et le contrat de l’espace. Ollama Cloud et les modèles distants d’Open WebUI transmettent les données à leurs services en aval ; une URL locale ne garantit pas une inférence locale. Les journaux et historiques du serveur intermédiaire relèvent de son exploitant. `store: false` chez OpenAI ne garantit pas une rétention nulle de tous ses traitements. |
| Contrats signés et notifications | Le PDF signé, la clause, les échéances, le responsable et le justificatif sont conservés dans le dossier SQLite de l’espace. | La suppression du dossier supprime ces enregistrements et fichiers de la base active. |
| Retours d’audience et renvois | Le serveur crée le compte rendu Word à partir des informations saisies. Un renvoi confirmé associe la date, le responsable et le rappel à la première version du compte rendu. | L’échéance reste dans le dossier si le compte rendu est supprimé. L’accès à la version source dépend des droits sur le document. |
| Clôtures et réouvertures | L’historique du dossier conserve la date, l’auteur, les points en attente et les personnes chargées du suivi. | La clôture conserve les documents, les liens de dépôt et les rappels. La suppression du dossier efface son historique de clôture de la base active. |
| Remises de copies expurgées | Les pages et masques sont traités sur l’installation. Le PDF approuvé pour le destinataire figure dans l’archive de remise. | Le fichier source reste rattaché au dossier. Les copies téléchargées sont conservées par leur destinataire. |
| Courriels classés dans un dossier | Le fichier .eml et les pièces jointes sont conservés dans SQLite sur l’installation du cabinet. L’aperçu affiche du texte. | Retirer le message efface les originaux qui lui sont exclusivement rattachés. Les pièces numérotées conservent leur texte. Les autres échanges et les remises archivées gardent leurs propres copies. |
| Recherche dans le corpus LEGI | Index consulté sur l’installation | La recherche dans cet index reste sur l’hôte de l’exploitant. |
| Recherche avec Openlegi | Serveur MCP configuré par l’espace | Les arguments transmis peuvent inclure des faits ou des noms issus de la question. Leur conservation dépend du service choisi. |
| OCR | Traitement local via Tesseract | Au premier usage, téléchargement des modèles linguistiques français/anglais depuis jsDelivr, puis cache local. Ce téléchargement expose des métadonnées réseau au CDN, pas les pièces à reconnaître. |
| Préférences du navigateur | Fournisseur/modèle, interface | Stockage local jusqu’à suppression ; aucune clé IA ni token Openlegi. Les premiers pas sont mémorisés dans la base par utilisateur/espace. |
| Journaux Docker | Hôte de l’exploitant | Rotation configurée en taille (3 fichiers de 10 Mo par service), pas en nombre de jours. Vérifier aussi le proxy, l’hôte et Euro-Office. |
| Dépôt de justificatifs | Le destinataire du lien voit les demandes choisies, leur état et les éventuels messages de correction. Le serveur du cabinet enregistre les fichiers et leur date de réception. | Le serveur conserve une empreinte du jeton. L’expiration ou la révocation ferme l’accès public. Le cabinet peut encore traiter les fichiers reçus. Une acceptation conserve l’original avec la pièce du dossier. |
| Notice du cabinet pour les dépôts | Un administrateur publie un nom, un contact, une durée ou des critères de conservation et, s’il le souhaite, une adresse de notice. Ces informations sont visibles avant la sélection du fichier sur les liens de dépôt valides du cabinet. | La mise à jour ou le retrait prend effet à la prochaine consultation du lien. Le texte de la notice informe sur la politique choisie par le cabinet. |
| Instructions de négociation et visas | Le dossier conserve les positions internes et l’historique des versions. Le bon à envoyer désigne le relecteur et la version concernée. | L’export de négociation communique les champs de réponse sélectionnés. Les notes de mandat et de décision restent dans l’espace de travail. |
| Sauvegardes | Emplacement choisi par l’exploitant | Archives contenant des données sensibles et la clé de chiffrement ; ni chiffrement de l’archive ni expiration automatique. Protection et purge à organiser. |

Les restrictions par dossier portent sur les opérations effectuées dans Peritumia. Le réglage IA locale autorise l’adresse de boucle locale d’Ollama depuis le serveur. L’exploitant doit aussi vérifier la configuration de ce service. Le masquage couvre les occurrences du nom du client tel qu’enregistré. Vérifiez les variantes, les métadonnées et les autres éléments identifiants. Le contrôle des références via Openlegi est une opération distincte, déclenchée par l’utilisateur. Le guide [bêta 3](beta3.md) précise le périmètre des exports et du double visa.

Les documents et textes SQLite ne sont pas chiffrés au repos par Peritumia. Le chiffrement des accès API ne protège pas les dossiers contre un accès complet à l’hôte. Une suppression dans l’interface ne garantit pas l’effacement des sauvegardes, journaux SQLite, caches Euro-Office ou copies des fournisseurs.

Dans une conversation, une image citée en Markdown est représentée par sa légende. Ouvrir la conversation ou insérer la réponse dans Word ne contacte pas le serveur de l’image.

Le mode temporaire évite la sauvegarde de la conversation et des nouveaux imports dans Peritumia ; il ne supprime ni les documents déjà enregistrés, ni les copies détenues par un fournisseur ou l’éditeur. Enregistrer un document issu de cette session est une action persistante.

## E-mails du serveur de cabinet

L’exploitant configure son SMTP. Ce prestataire reçoit l’adresse du destinataire, l’objet, le nom du cabinet pour une invitation et un lien personnel ; aucun dossier, pièce ou contenu juridique n’est inclus. La conservation chez le prestataire dépend de son contrat, distinct de la conservation d’un an des e-mails reçus par l’éditeur du site public.

Les empreintes des liens de récupération expirent après 30 minutes, celles de vérification après 24 heures ; une tâche les purge à expiration. Les invitations restent valables 7 jours. Le compte conserve la date et la provenance de la preuve de contrôle de l’adresse. Une invitation remise manuellement ne constitue pas cette preuve. Les compteurs de limitation sont indexés par empreintes d’adresse/IP et expirent après 15 minutes ; leur purge est périodique. Ces empreintes ne doivent pas être considérées comme anonymes. Les sauvegardes peuvent contenir des copies antérieures de ces lignes, ainsi que les identifiants SMTP dans le fichier d’environnement.

Les e-mails de récupération/vérification sont préparés en mémoire et ne sont pas archivés par l’application. Une panne SMTP ou un redémarrage peut nécessiter une nouvelle demande. Le SMTP exige TLS avec certificat vérifié. Les liens ne sont consommés que sur confirmation explicite, pas par la simple consultation d’un e-mail.

## Avant une exploitation avec des données réelles

L’exploitant doit définir et communiquer sa politique de conservation, protéger l’hôte et les sauvegardes, configurer HTTPS pour un accès distant et vérifier les contrats/localisations des prestataires qu’il choisit. Un hébergement de Peritumia en France ne localise pas automatiquement les traitements des API IA ou du serveur MCP.

Les tests du dépôt utilisent des identités et dossiers fictifs. Les issues GitHub et captures jointes ne doivent contenir ni document client, ni secret, ni lien d’invitation ou capacité Euro-Office. Utiliser [SECURITY.md](../SECURITY.md) pour un signalement confidentiel.
