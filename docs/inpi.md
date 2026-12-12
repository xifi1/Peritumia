# Relier les documents publics du RNE à un dossier

La connexion INPI sert à consulter les **actes, statuts et comptes annuels publics** des entreprises déjà rattachées à un dossier. Elle n’est pas nécessaire pour rechercher une entreprise dans l’annuaire. Chaque espace individuel ou cabinet dispose de ses propres paramètres.

## Configurer l’accès

1. Vérifiez vos accès aux API Entreprises depuis votre compte DATA INPI, rubrique **Mes accès API / SFTP**. Consultez la [page d’accès aux données du RNE](https://data.inpi.fr/content/editorial/Acces_API_Entreprises) pour connaître les jeux de données proposés et les conditions applicables.
2. En tant qu’administrateur de l’espace, ouvrez **Paramètres**, puis **INPI**.
3. Choisissez **Production** pour les documents destinés au dossier. La **Préproduction** est réservée aux essais. Utilisez l’adresse électronique et le mot de passe du compte autorisé pour cet environnement.
4. Cliquez sur **Enregistrer l’accès INPI**. Les identifiants sont chiffrés sur le serveur de Peritumia, sans connexion au registre à cette étape.
5. Cliquez sur **Tester la connexion INPI**. Ce test vérifie l’authentification avec les identifiants enregistrés, sans envoyer de SIREN. L’accès effectif à chaque PDF dépend des documents publics diffusés par le registre.

L’administrateur peut remplacer ou supprimer la connexion. Le serveur invalide le jeton en mémoire et écarte les réponses en cours liées à l’ancienne configuration. Pour révoquer également les accès chez le fournisseur, intervenez dans le compte INPI.

## Consulter ou importer un document

Depuis la fiche entreprise du dossier, vérifiez le SIREN. Dans **Documents INPI**, les pièces déjà importées sont accessibles localement. Cliquez sur **Consulter les documents INPI** pour transmettre ce SIREN et demander la liste actuelle des documents. Les filtres s’appliquent à la liste reçue.

- **Aperçu** demande le PDF sélectionné et permet de le lire avant classement. Aucun original n’est enregistré dans le dossier à cette étape.
- **Importer une pièce INPI** demande une confirmation. Le serveur vérifie à nouveau la présence du document dans la liste et ses métadonnées individuelles. Le SIREN, l’identifiant et la catégorie doivent correspondre. Les entrées supprimées, ambiguës, confidentielles ou sans indication de publicité sont exclues.
- **Relire le PDF conservé** ouvre l’original local, même si la connexion INPI a été supprimée. Les règles d’accès et d’export du dossier s’appliquent aux PDF. Le classement d’une pièce exige un droit d’écriture.

Le fichier original est conservé avec son empreinte SHA-256. Le texte est extrait localement, avec reconnaissance optique sur les pages peu lisibles. Vérifiez le PDF en cas de doute sur la transcription. Une pièce déjà présente dans ce dossier avec les mêmes octets est réutilisée, hors numérotation adverse. Un fichier modifié peut être conservé comme nouvelle pièce. L’historique de provenance indique notamment la référence INPI, le SIREN, l’environnement et la date d’import.

Dissocier une entreprise ne supprime pas les pièces du dossier. Les imports en cours sont interrompus si le rattachement est supprimé ou remplacé entre-temps. Supprimer la pièce retire son original et son lien de provenance INPI.

**Retraits de documents.** L’INPI peut retirer un PDF de la diffusion publique. Actualisez la liste et vérifiez le statut du document avant de le rediffuser. Les guides techniques de l’INPI demandent aux rediffuseurs de traiter les suppressions signalées par le registre. La [veille programmée facultative](veille-beta4.md) peut signaler une évolution de la liste des PDF publics. Elle ne synchronise pas les retraits et ne détruit pas les originaux déjà classés.

## Données, sécurité et limites

L’identifiant et le mot de passe sont stockés avec les autres secrets de l’espace, sous chiffrement AES-256-GCM. Dans la bêta 6, la clé de ces accès est conservée dans la base SQLCipher. Gardez le [kit de secours](security/chiffrement.md) à l’écart des sauvegardes. Le serveur obtient un jeton auprès de l’INPI et le réutilise en mémoire pendant cinq minutes au maximum. Le navigateur ne reçoit ni les identifiants enregistrés ni le jeton du registre.

Les appels utilisent exclusivement HTTPS, sans redirection ni bascule vers l’autre environnement. L’identifiant du dossier, les notes et les documents du cabinet ne sont pas transmis au registre. L’INPI reçoit les identifiants de connexion lors de l’authentification, puis le jeton d’accès et les références nécessaires à la consultation.

| Environnement | Racine des appels serveur                                  |
| ------------- | ---------------------------------------------------------- |
| Production    | `https://registre-national-entreprises.inpi.fr/api/`       |
| Préproduction | `https://registre-national-entreprises-pprod.inpi.fr/api/` |

| Opération                                                 | Méthode et chemin                                 |
| --------------------------------------------------------- | ------------------------------------------------- |
| Authentification par adresse électronique et mot de passe | `POST sso/login`                                  |
| Documents attachés à l’entreprise                         | `GET companies/{siren}/attachments`               |
| Métadonnées et PDF d’un acte ou de statuts                | `GET actes/{id}` puis `GET actes/{id}/download`   |
| Métadonnées et PDF d’un bilan                             | `GET bilans/{id}` puis `GET bilans/{id}/download` |

La liste est limitée à 8 Mio et à 5 000 entrées par catégorie. Chaque PDF doit tenir dans 20 Mio et 150 pages. L’authentification et les requêtes de métadonnées disposent de 15 secondes par appel. Le téléchargement dispose de 30 secondes. Une réponse trop volumineuse, un PDF illisible ou une incohérence d’identification interrompt l’opération. En cas de quota atteint, réessayez plus tard.

## Documentation officielle et essai local

Les parcours et les champs proviennent des guides de l’INPI sur les [actes PDF](https://www.inpi.fr/sites/default/files/2025-06/documentation%20technique%20API%20Actes%20v4.0.pdf) et les [comptes annuels PDF et saisis](https://www.inpi.fr/sites/default/files/2026-09/documentation%20technique%20API_comptes_annuels%20v6-1-AA.pdf). Le connecteur exploite les PDF publics. Il ignore les comptes saisis en JSON et les données soumises à habilitation particulière.

La commande suivante utilise un serveur HTTP local et des réponses INPI simulées, avec de vrais PDF de test et sans identifiants réels.

```sh
node --import tsx --test tests/inpi.test.ts
```
