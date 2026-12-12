# Connecter Judilibre par PISTE

La connexion Judilibre permet de rechercher puis de consulter des décisions diffusées par la Cour de cassation. Elle appartient à l’espace individuel ou au cabinet actuellement ouvert. Elle fonctionne indépendamment d’Openlegi et des fournisseurs d’IA.

## Préparer l’accès

1. Créez un compte sur [PISTE](https://piste.gouv.fr/) et activez-le.
2. Choisissez l’environnement. Le **bac à sable** sert aux essais. Pour vérifier une référence, utilisez la **production** et contrôlez la décision sur le site de la Cour.
3. Acceptez les conditions applicables à Judilibre dans cet environnement et activez l’API pour votre application PISTE. La [procédure de la Cour de cassation](https://github.com/Cour-de-cassation/judilibre-search#premiers-pas-sur-piste-et-sur-lapi) détaille les étapes d’inscription et de raccordement.
4. Dans Peritumia, un administrateur ouvre **Paramètres**, puis **Judilibre**. Sélectionnez le même environnement et le mode d’accès fourni par PISTE.
5. Enregistrez les identifiants. Cette action est locale. **Tester la connexion enregistrée** interroge la nomenclature des juridictions, sans transmettre de recherche ni de dossier. Un test réussi confirme que la connexion répond à cette requête.

| Mode délivré par PISTE | Champs à renseigner                 | Utilisation par le serveur                                                                                                                                                                             |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clé d’API              | `KeyId` de l’application            | En-tête HTTP `KeyId`, suivant [l’exemple de la Cour](https://github.com/Cour-de-cassation/judilibre-search#tester-lapi)                                                                                |
| OAuth 2.0              | Identifiant client et secret client | Flux `client_credentials`, portée `openid`, puis en-tête `Authorization: Bearer`, selon le [guide PISTE](https://piste.gouv.fr/images/com_apiportal/documentation/UserGuide_navigation_FR.pdf#page=29) |

Le serveur utilise exclusivement le mode choisi. Pour changer de mode ou d’environnement, renseignez à nouveau les identifiants correspondants. Seul un administrateur peut configurer, tester ou supprimer l’accès. Les membres autorisés à lire l’espace peuvent consulter Judilibre avec cette connexion.

## Ce qui circule et ce qui reste dans l’espace

- **Recherche** — Les termes saisis et les filtres choisis sont envoyés à PISTE. Évitez les noms des parties et les informations confidentielles. Une référence ECLI ou un numéro de pourvoi peut servir de recherche, comme le prévoit [le moteur de la Cour](https://github.com/Cour-de-cassation/judilibre-search/blob/master/src/modules/elastic/query.js).
- **Lecture** — Le serveur demande une décision par identifiant. Il vérifie que l’identifiant retourné correspond à celui demandé et construit le lien vers le domaine officiel de la Cour. Les extraits de recherche peuvent omettre des éléments importants. Vérifiez le texte intégral et la date avant de citer une décision.
- **Veille** — Les recherches enregistrées pour un dossier et leurs résultats relèvent de la veille de ce dossier. Le connecteur de recherche seul ne crée pas de veille. L’ouverture d’une décision ne l’envoie pas à un fournisseur d’IA.
- **Identifiants** — Le serveur chiffre les paramètres avec AES-256-GCM. Dans la bêta 6, la clé de ces accès est conservée dans la base SQLCipher. Gardez le [kit de secours](security/chiffrement.md) à l’écart des sauvegardes. Les interfaces de statut ne renvoient ni la clé d’API ni le couple client. Les jetons OAuth restent en mémoire, avec une durée de réutilisation plafonnée à une heure et une marge de 30 secondes avant expiration.
- **Rotation** — Une modification ou une suppression des identifiants invalide la révision précédente. Les réponses déjà en cours avec cette révision sont écartées. Si vous avez aussi besoin de révoquer les identifiants chez le fournisseur, faites-le dans PISTE.

## Réseau et limites

Seuls les hôtes HTTPS officiels correspondant à l’environnement sélectionné sont utilisés. Les redirections sont refusées. [PISTE publie les URL de service et d’authentification](https://piste.gouv.fr/decommissionnement-des-url-piste-historiques).

| Environnement | API                                                           | OAuth 2.0                                             |
| ------------- | ------------------------------------------------------------- | ----------------------------------------------------- |
| Bac à sable   | `https://sandbox-api.piste.gouv.fr/cassation/judilibre/v1.0/` | `https://sandbox-oauth.piste.gouv.fr/api/oauth/token` |
| Production    | `https://api.piste.gouv.fr/cassation/judilibre/v1.0/`         | `https://oauth.piste.gouv.fr/api/oauth/token`         |

Le serveur utilise les opérations `GET /search`, `GET /decision` et, pour le test explicite, `GET /taxonomy?id=jurisdiction&key=cc`. Les champs et paramètres sont décrits dans le [contrat Swagger de Judilibre](https://github.com/Cour-de-cassation/judilibre-search/blob/master/public/JUDILIBRE-public-swagger.json). Les codes de filtre proviennent des [nomenclatures publiées par la Cour](https://github.com/Cour-de-cassation/judilibre-search/tree/master/src/taxons).

Peritumia accepte jusqu’à 500 caractères de recherche. La Cour de cassation est la juridiction par défaut. La première page porte le numéro 0. Une page contient 10 résultats par défaut et 50 au maximum. Pour aller au-delà des [10 000 premiers résultats accessibles](https://github.com/Cour-de-cassation/judilibre-search/blob/master/src/api/search.js), affinez les critères ou les dates.

Une réponse de recherche ou de lecture est limitée à 4 Mio après décompression. Une décision de plus d’un million de caractères est refusée pour éviter de présenter une version tronquée. Le délai réseau est de 20 secondes pour une opération Judilibre et de 10 secondes pour l’obtention d’un jeton OAuth.

En cas d’accès refusé, vérifiez l’environnement, l’activation de Judilibre et le type d’identifiants. En cas de quota atteint, attendez avant de relancer. Les [conditions de réutilisation de la Cour de cassation](https://www.courdecassation.fr/conditions-generales-dutilisation-pour-la-reutilisation-des-donnees-judiciaires-ouvertes-open-data) s’appliquent aux données consultées.

## Contrôle local

La commande suivante crée un serveur HTTP de test sur la boucle locale et simule toutes les réponses PISTE. Elle n’utilise aucun compte réel.

```sh
node --import tsx --test tests/judilibre.test.ts
```
