# Connecter un fournisseur IA

Ouvrez **Paramètres → Connexions IA** ou l’étape **Votre IA** des premiers pas. Dans un cabinet, l’administrateur configure les clés API partagées. Chaque membre habilité à écrire peut aussi connecter son propre compte ChatGPT sur une installation locale.

## Choisir un modèle

L’utilisateur ou l’administrateur choisit le modèle à utiliser. Le modèle reste à choisir même si le fournisseur n’en propose qu’un. GPT‑6.2 Sol est une option lorsque le fournisseur le propose. Aucun modèle n’est imposé par les consignes du cabinet, le barème ou les essais de recette.

La préférence est propre au navigateur, au membre, à l’espace, au fournisseur et au mode de facturation. Pour ChatGPT, elle dépend aussi du compte connecté. Si vous remplacez la clé ou l’adresse d’un serveur, vérifiez que le modèle mémorisé convient toujours. En passant à la RC2, sélectionnez à nouveau le modèle si votre ancien choix était commun au navigateur. Si le catalogue change, vérifiez l’identifiant ou choisissez un autre modèle avant de poursuivre. Vous pouvez revenir à ce réglage sans remplacer la clé.

## OpenAI

| Mode | Quel compte est débité ? | Comment le connecter ? |
| --- | --- | --- |
| Clé API | Le projet OpenAI associé à la clé, selon les tokens consommés et les tarifs du modèle. | Choisissez le mode clé API et enregistrez la clé de votre espace. |
| Compte ChatGPT (OAuth) | Le compte ChatGPT connecté, dans la limite de son forfait éligible ou de ses crédits disponibles. | Choisissez le mode compte ChatGPT, puis **Continuer avec ChatGPT**. Autorisez Peritumia à utiliser votre forfait dans la fenêtre OpenAI, puis revenez dans Peritumia. |

Listez les modèles pour la connexion choisie, puis sélectionnez celui à utiliser. La clé API et le compte ChatGPT peuvent rester configurés ensemble. En cas de quota atteint, vous pouvez attendre son renouvellement ou changer vous-même de mode dans les paramètres. Peritumia utilise uniquement le mode choisi pour la demande.

La connexion ChatGPT est personnelle dans chaque espace, y compris au sein d’un cabinet. Vous pouvez la déconnecter dans Peritumia et gérer son accès et sa consommation dans les paramètres de ChatGPT.

La connexion OAuth proposée ici fonctionne quand le navigateur et l’installation Peritumia tournent sur la même machine, y compris avec Docker local. Elle utilise le retour sur `127.0.0.1` prévu par OpenAI pour les applications open source. En déploiement serveur HTTPS, la connexion OpenAI disponible est la clé API. OpenAI indique actuellement que les comptes ChatGPT Plus et Pro éligibles peuvent autoriser l’utilisation de leur forfait. [Disponibilité et conditions OpenAI](https://developers.openai.com/siwc/quickstart) · [Connexion des applications open source](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)

## Adapter la réponse au destinataire

Peritumia applique automatiquement les [consignes du cabinet](../server/cabinet-prompt.md) à la conversation, aux modèles et à l’assistant de rédaction. Dans la demande, précisez la partie représentée, le destinataire, l’objectif et les contraintes de forme. Vous pouvez relire les consignes et les éléments transmis dans l’aperçu avant envoi.

Pour une note interne, vous pouvez partir de cette demande et la comparer aux [cas de recette du cabinet](recette-prompt-cabinet.md).

> Nous représentons le prestataire. Prépare une note interne de dix lignes sur le règlement de la facture. Distingue la somme facturée, le virement annoncé et les encaissements justifiés. Termine par la pièce à demander.

Pour les nouvelles réponses, les avertissements de Peritumia apparaissent dans **Points à vérifier**. Le bouton **Copier la réponse** et le transfert vers Word excluent ces indications. Elles restent visibles à la réouverture d’une conversation conservée et ne repartent pas dans l’historique envoyé au modèle. Relisez le texte lui-même avant envoi. Les réserves rédigées par le modèle restent dans la réponse. Les anciens échanges conservent leur texte d’origine.

## Relire les pièces et les projets

- Pour un modèle de rédaction guidée, l’assistant vise un plan de 90 mots. Si le plan dépasse 120 mots ou le plafond que vous avez précisé pour le plan, **Raccourcir le plan** prépare une demande modifiable. Relisez-la avant de confirmer l’envoi. Vous pouvez aussi valider le plan tel quel. La longueur demandée pour le document reste indépendante.
- Un renvoi comme `[Expertise.pdf, p. 2–4]` ouvre la page 2. Utilisez **Page suivante** pour lire la suite. Les trois pages doivent figurer dans les extraits transmis pour que le renvoi soit actif. Si une page manque, vérifiez la sélection avant de réutiliser le texte.
- Dans un contrat de prestation, Peritumia contrôle certaines formulations sur la confidentialité, les prestations supplémentaires, la remise, la fin du contrat et les pénalités. Si une condition reste sans appui dans la fiche relue ou le passage cité, le projet reste consultable et son transfert est suspendu. **Préparer une correction** remplit la demande suivante. Vérifiez-la avant de confirmer l’envoi.
- Pour une citation suivie d’un renvoi, Peritumia vérifie les mots sur la page ou le bloc indiqué. Le gras, l’italique et la casse de la première lettre peuvent varier. **Citation abrégée** invite à vérifier le sens des mots omis entre les fragments. Une citation introuvable nécessite une comparaison avec l’original.
- Après un échec de recherche, lisez la cause affichée avant de réessayer. Vérifiez la connexion si l’accès est refusé. Si la demande est bloquée pour protéger des données sensibles, reformulez-la sans coordonnées. Les sources obtenues par les autres recherches restent disponibles. Un résultat partiel appelle une vérification complémentaire.

Ces contrôles ciblés peuvent signaler une paraphrase étayée ou laisser passer une formulation inhabituelle. Ils ne dispensent pas d’une relecture du dossier.

## Contrôler une réponse sur pièces

1. Dans l’assistant, passez en mode direct et sélectionnez les pièces utiles. Retirez les sources juridiques jointes et quittez le modèle guidé, le cas échéant. Choisissez **Contrôle sur pièces** pour le prochain envoi. La recherche complémentaire reste désactivée pendant ce contrôle.
2. Précisez l’objet de la demande. Pour un solde, joignez la facture, les avoirs et le justificatif des encaissements ou de leur absence. Pour un forfait, indiquez deux mois inclusifs et joignez le contrat et son avenant signés. Le changement doit prendre effet le premier du mois. Pour deux devis, nommez A et B et précisez le transport dans chaque offre HT.
3. Le calendrier interne exige une consigne écrite, une ouverture du lundi au vendredi, la réception complète, la remise et les fermetures. Le calcul exclut le jour de réception. Il ne couvre aucun délai de droit ou de procédure. Pour une décision, **Motifs et dispositif** restitue séparément les passages sur les demandes, les motifs et le dispositif.
4. Relisez le numéro de chaque pièce et le nom de fichier envoyé. Utilisez **Masquer ce nom** pour substituer un pseudonyme dans les extraits et la question. Vérifiez le contenu complet avant de confirmer, y compris les initiales et noms abrégés. Pour écarter un extrait d’un contrôle, revenez à la sélection des pièces.
5. Comparez les passages aux originaux. Les calculs utilisent des centimes ou des jours entiers. Le rapprochement des données avec un extrait ne garantit ni l’exhaustivité des pièces ni la bonne interprétation de l’opération. En cas de suspension, vérifiez l’OCR, la période et les données manquantes avant de refaire une demande. Chaque nouvel envoi nécessite une confirmation.

Une réponse habituelle peut comporter des erreurs de calcul ou inverser le sens d’un motif. Les avertissements sur les citations et l’objet d’une négation couvrent certaines formulations seulement. Les résultats d’outils sans URL ni identifiant reconnu dans la réponse sont regroupés sous **Autres résultats et sources jointes**. Un lien actif permet de retrouver le passage à relire.

Lors d’une reprise de brouillon, confirmez les ajouts de pièces. Une demande enregistrée avec succès libère le brouillon d’origine correspondant. Une annulation, un échec ou une modification concurrente le préserve. Avant le passage à Word, vérifiez les renvois signalés comme indisponibles. Si vous poursuivez, cette mention reste dans le document.

## Consommation et plafond IA

Dans **Paramètres → Connexions IA**, ouvrez **Consommation et plafond IA**. L’accès est réservé aux administrateurs de l’espace, hors essai. Choisissez le mois en cours ou le mois précédent, puis dépliez une demande pour voir chacun de ses appels. Utilisez **Actualiser** pour vérifier les appels en cours.

Le suivi commence à l’installation de la version qui l’introduit. Il comprend les générations de l’assistant, y compris les sessions temporaires, les échecs après tentative d’envoi et les nouveaux appels au modèle après utilisation d’un outil. Le test de connexion, la liste des modèles et les requêtes aux outils eux-mêmes sont exclus. Chaque appel est rattaché au mois de son envoi en UTC. Une demande à cheval sur deux mois apparaît dans chacun pour les seuls appels du mois concerné.

Les totaux distinguent chaque fournisseur et séparent les appels par clé API des appels sur forfait ChatGPT. Le cache est déjà compris dans l’entrée. Si un compteur manque, les totaux additionnent les seules valeurs reçues. Une estimation partielle exclut les appels sans prix calculable. Les [durées de conservation](privacy.md#suivi-de-la-consommation-ia) s’appliquent aussi aux sessions temporaires.

### Barème intégré à la RC2

Les montants sont des estimations en USD par million de jetons, au tarif standard de l’API OpenAI. Peritumia applique le tarif du modèle renvoyé par le fournisseur ou, à défaut, celui du modèle demandé.

| Modèle et version reconnue | Entrée hors cache | Entrée en cache | Sortie |
| --- | ---: | ---: | ---: |
| [GPT-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) · `gpt-5.4`, `gpt-5.4-2026-03-05` | 2,50 | 0,25 | 15,00 |
| [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) · `gpt-5.4-mini`, `gpt-5.4-mini-2026-03-17` | 0,75 | 0,075 | 4,50 |
| [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) · `gpt-6.2-sol` | 2,00 | 0,10 | 10,00 |

Avec GPT-6.2 Sol par clé API, Peritumia utilise un effort de raisonnement moyen et désactive la mise en cache automatique des demandes en sélectionnant le [mode explicite sans point de cache](https://developers.openai.com/api/docs/guides/prompt-caching). Par prudence, la réserve de Sol applique à toute l’entrée le tarif d’écriture en cache de 30 minutes, soit 2,50 USD par million de jetons. Le coût estimé tient compte des compteurs réellement reçus.

Au-delà de 272 000 jetons d’entrée sur un appel GPT-5.4 ou GPT-6.2 Sol, les tarifs d’entrée, y compris les lectures et écritures en cache, sont doublés et celui de sortie est multiplié par 1,5 pour tout l’appel. Si le modèle est inconnu, le niveau de service différent du tarif standard ou les compteurs incomplets, le coût reste indisponible. Les frais annexes, remises et évolutions du tarif peuvent modifier le montant facturé. Vérifiez la facture du fournisseur.

### Définir un plafond mensuel

Par défaut, aucun plafond n’est actif. Sur le mois en cours, saisissez un montant en USD puis sélectionnez **Enregistrer le plafond**. Saisissez **0** pour suspendre les nouveaux envois par clé API OpenAI. **Retirer le plafond** rétablit les envois sans limite locale. Le serveur peut demander de confirmer votre identité avant une modification. Le montant reste configuré d’un mois à l’autre et la consommation repart à zéro le premier jour du mois à 0 h UTC.

Le plafond couvre tous les membres de cet espace utilisant une clé API OpenAI. Les autres espaces, les usages externes de la même clé, ChatGPT et les autres fournisseurs sont indépendants. Peritumia ne change jamais automatiquement de mode de facturation.

Avant chaque appel, y compris après un outil, Peritumia déduit du budget disponible les coûts estimés et les réserves en cours. La nouvelle réserve compte un jeton par octet du corps UTF-8 envoyé, plus 1 024 jetons de marge, sans remise de cache, et 7 000 jetons de sortie. L’envoi peut être refusé avant d’avoir atteint le plafond. Ce calcul prudent ne garantit pas un maximum sur la facture OpenAI.

Quand le coût devient calculable, il remplace la réserve. Sinon, celle-ci reste déduite jusqu’à la fin du mois, même après un incident réseau ou un redémarrage. Un plafond actif bloque les modèles sans tarif connu. Si un appel antérieur du mois reste sans tarif ni réserve, le blocage s’applique à tous les nouveaux envois par clé API OpenAI tant que le plafond reste actif ce mois.

## Ollama

1. Installez Ollama séparément et téléchargez un modèle de texte adapté à votre machine.
2. Choisissez **Ollama** et renseignez l’adresse accessible depuis le serveur Peritumia : par exemple `http://localhost:11434/v1` si les deux programmes tournent directement sur la même machine. La clé est facultative pour un serveur local sans authentification.
3. Pour Ollama Cloud, utilisez `https://ollama.com/v1` et votre clé Ollama. Les traitements sont alors distants.
4. Enregistrez la connexion, cliquez sur **Tester et lister les modèles**, puis sélectionnez l’identifiant exact du modèle dans **Modèle de texte**.

Peritumia utilise l’[API compatible OpenAI d’Ollama](https://docs.ollama.com/api/openai-compatibility), avec `/v1/models` et `/v1/chat/completions`. Le modèle doit prendre en charge les appels d’outils pour interroger Openlegi depuis l’assistant. La liste des modèles ne garantit ni cette capacité ni la qualité juridique des réponses.

## Open WebUI

1. Dans Open WebUI, l’administrateur doit activer les clés API et accorder leur utilisation aux comptes concernés. Créez votre clé dans **Settings → Account**.
2. Choisissez **Open WebUI**, renseignez l’URL de base de son API, par exemple `https://ia.cabinet.example/api`, et la clé. Un préfixe de reverse proxy est accepté, par exemple `https://cabinet.example/ia/api`.
3. Si l’administrateur restreint les endpoints des clés, autorisez `/api/models` et `/api/chat/completions` (avec le préfixe éventuel).
4. Enregistrez, listez les modèles, puis choisissez un modèle de texte accessible à cette clé.

Peritumia demande des réponses JSON sans streaming. Désactivez un éventuel réglage **Stream Chat Response** imposé sur le modèle Open WebUI : ce réglage peut prendre le dessus sur la requête. Les appels d’outils Openlegi sont exécutés par Peritumia ; ils nécessitent un modèle compatible. Aucun outil Open WebUI côté serveur n’est activé par cette intégration.

Références : [endpoints Open WebUI](https://docs.openwebui.com/reference/api-endpoints/) et [activation des clés API](https://docs.openwebui.com/features/authentication-access/api-keys/).

## Réseau, Docker et serveur de cabinet

L’adresse est contactée par le **serveur Peritumia**, pas par le navigateur. Dans un conteneur, `localhost` désigne ce conteneur, pas votre ordinateur.

- Docker Desktop : une installation Ollama sur l’hôte peut être jointe par `http://host.docker.internal:11434/v1`, si Ollama écoute sur une interface accessible au conteneur.
- Docker Linux : utilisez une adresse du réseau privé ou ajoutez explicitement `host.docker.internal:host-gateway` aux `extra_hosts` du service `app` dans un fichier Compose complémentaire.
- Sur un réseau privé, configurez l’écoute et le pare-feu du serveur IA pour autoriser uniquement les machines nécessaires. Ne publiez pas un serveur Ollama sans authentification sur Internet.

L’exploitant configure `AI_ALLOWED_ORIGINS` dans `.env` (développement), `.env.docker` (Compose local) ou `.env.server` (cabinet). Ce sont des **origines**, sans chemin API, séparées par des virgules :

```dotenv
AI_ALLOWED_ORIGINS=http://host.docker.internal:11434,https://ia.cabinet.example,https://ollama.com
```

En mode serveur, toutes les origines Ollama/Open WebUI doivent être explicitement autorisées, y compris HTTPS. En mode local, HTTPS et la boucle locale sont acceptés ; HTTP sur le réseau privé nécessite aussi cette autorisation. Utilisez la procédure de redémarrage de votre installation après modification. Les redirections HTTP sont refusées afin de ne pas transférer une clé vers une autre adresse.

L’URL racine est acceptée : Peritumia ajoute `/v1` pour Ollama et `/api` pour Open WebUI. Ne saisissez pas un endpoint complet `/models` ou `/chat/completions`. Pour changer l’adresse d’une connexion authentifiée, saisissez à nouveau la clé ; une clé existante n’est pas transférée automatiquement vers une nouvelle adresse. Pour retirer l’authentification Ollama, retirez la connexion puis recréez-la sans clé.

## Données et vérification

Les questions, extraits de documents et résultats Openlegi sont transmis à l’adresse configurée. Open WebUI peut lui-même appeler des fournisseurs distants et conserver ses propres journaux. Le mode temporaire de Peritumia ne désactive pas la conservation des services en aval. Vérifiez leur configuration avant d’envoyer des dossiers confidentiels.

Le bouton de test liste les modèles, sans génération payante. Les tests automatisés de cette intégration utilisent des serveurs fictifs ; ils ne remplacent pas la validation du modèle et du serveur réellement installés. Ollama et Open WebUI sont des services installés séparément, non inclus dans l’image Peritumia.

## Contrôler la destination effective

L’adresse de boucle locale et le nom visible du modèle ne démontrent pas un traitement local. La bêta refuse les identifiants Ollama explicitement cloud quand le dossier impose un traitement local. Vérifiez les alias, les éventuels relais et l’absence de transmission sur le réseau. Pour désactiver les fonctions cloud, configurez `OLLAMA_NO_CLOUD=1` sur le serveur Ollama et redémarrez-le, selon [la documentation d’Ollama](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Contrôlez séparément la destination réelle des modèles Open WebUI.
