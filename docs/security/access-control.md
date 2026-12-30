# Contrôles d’accès

La matrice tient compte des droits applicables depuis la [RC3](../rc3.md#avant-de-changer-de-version). Les cinq constats ci-dessous décrivent l’audit du 30 septembre 2026. La [fiche de recette RC4](../recette-rc4.md) précise les vérifications à refaire lors d’une restauration.

## Périmètre et architecture

Audit du stockage SQLite, des routes d’authentification, des comptes et cabinets, des clés IA/Openlegi, des documents/versions et d’Euro-Office, ainsi que de l’accès aux fichiers depuis le serveur de développement. Tests dans des bases temporaires avec des comptes et identifiants synthétiques.

**Il n’y a pas de politique RLS native dans cette base SQLite.** L’isolation est assurée par le serveur applicatif. Le navigateur n’accède pas directement à SQLite. Le contexte authentifié (`server/access.ts`) contient l’utilisateur, l’espace actif et le rôle ; il est transmis via AsyncLocalStorage et revérifié à chaque opération de stockage. Un rôle inconnu ou un contexte expiré/révoqué entraîne un refus.

Les requêtes de lecture, d’historique et de suppression sont bornées par `workspace_id`. Les mises à jour conservent l’espace et le propriétaire existants. Pour les anciennes versions Word, le serveur vérifie aussi l’accès au dossier d’origine ou la décision explicite de partager cet historique. La copie d’une version enregistrée commence son propre historique sans reprendre ses relectures, visas et points de négociation. Les contrôles de relations vérifient l’accès au dossier/document parent. Le contrôle global d’existence d’un UUID ne renvoie qu’un booléen interne : il empêche de présenter un document étranger comme un nouveau brouillon temporaire.

## Matrice appliquée

| Ressource / action | Individuel | Administrateur du cabinet | Éditeur du cabinet | Lecteur du cabinet |
| --- | --- | --- | --- | --- |
| Dossier privé, pièce ou document sans dossier | Son propriétaire | Son propriétaire seulement | Son propriétaire seulement | Son propriétaire seulement, en lecture |
| Dossier partagé, pièces et documents | Sans partage avec d’autres comptes | Lecture et modification selon habilitation | Lecture et modification selon habilitation | Lecture et export selon habilitation |
| Conversations de l’assistant IA | Ses conversations | Selon les droits sur le dossier ou la conversation sans dossier | Selon les droits sur le dossier ou la conversation sans dossier | Refus, y compris les titres, l’historique et les résultats de recherche |
| Versions / DOCX natif | Droits du document et de la version | Droits du document et de la version | Droits du document et de la version | Lecture et export des versions autorisées, aucune restauration |
| Gérer les clés IA / Openlegi | Ses propres accès | Accès du cabinet | Refus | Refus |
| Utiliser les accès du cabinet | Aucun repli vers un cabinet | Selon les règles de l’espace | Selon les règles de l’espace | Recherches Openlegi autorisées en lecture, aucun envoi à l’assistant |
| Invitations et rôles | Créer un cabinet pour inviter | Autorisé, dernier administrateur protégé | Refus | Refus |
| Autre espace non rejoint | Refus | Refus | Refus | Refus |

Pour un lecteur, le serveur exclut toutes les conversations des [données de l’espace](../../server/store.ts) et des [résultats de recherche](../../server/workspace-search.ts). Cette restriction reste valable si le lecteur a créé la conversation avant un changement de rôle. Les textes déjà copiés dans un document partagé suivent les droits de ce document.

Le choix d’espace vient de la session vérifiée. Un champ `scope`, un identifiant de propriétaire ou un identifiant d’espace forgé dans une requête ne sélectionne pas les accès d’un tiers. Les clés ne sont pas renvoyées par l’API. Les membres d’un cabinet n’utilisent jamais une clé personnelle de repli.

## Constats et corrections

1. **Fichier SQLite accessible sans connexion via Vite.** Avant correction, une requête HEAD sur `/.data/peritumia.sqlite` retournait 200. Le serveur de développement bloque désormais `.data`, `.codex`, `.git`, les fichiers d’environnement, les clés/certificats, les bases et leurs journaux, les fichiers serveur et les rapports privés de tests. Les protections Vite par défaut sont conservées. La vérification locale donne 403, également pour les chemins `/@fs/` et les variantes d’import. Le test utilise un fichier synthétique, sans télécharger les données existantes. Configuration : `vite.config.ts`. Référence : [Vite — server.fs.deny](https://vite.dev/config/server-options#server-fs-deny).
2. **Historique SQL et relations insuffisamment défensifs.** Des tests directs du module de stockage ont reproduit l’insertion d’une version liée à un document étranger et l’inclusion d’une ligne incohérente d’un autre espace dans un historique. Cela nécessitait un appel interne au stockage ou une ligne préexistante incohérente ; aucun endpoint HTTP d’insertion arbitraire de versions n’a été trouvé. Les parents sont désormais contrôlés, l’historique et les cascades SQL explicitement filtrés par espace, les types de ressources et rôles inconnus refusés.
3. **URL de cache Euro-Office insuffisamment liée à la session.** Le contrôle de l’origine et du préfixe `/cache/files/` était insuffisant pour distinguer deux sessions. Les sauvegardes, exports et callbacks exigent désormais le répertoire de la clé du document autorisé. Les clés voisines et les chemins encodés de contournement sont rejetés avant tout téléchargement. Les exports DOCX/PDF sont vérifiés avec le véritable Euro-Office local.
4. **Révocation pendant une conversion Word.** Les droits sur une version sont revérifiés après la conversion asynchrone, avant d’en retourner les octets. Un test suspend la conversion, modifie le rôle, puis vérifie le refus de la réponse.
5. **Connexion concurrente avec un changement de mot de passe.** Après vérification scrypt, le serveur vérifie que le hachage n’a pas changé entre-temps. Un test suspend une connexion avec l’ancien mot de passe, change ce mot de passe, puis vérifie qu’aucune nouvelle session n’est délivrée à la requête suspendue.

## Vérifications reproductibles

```sh
npm run build
npm test
npm run test:e2e
```

- `tests/access-store.test.ts` : contextes absents/invalides, rôles inconnus, espaces différents, dossiers privés, lecteur, relations étrangères, lignes incohérentes et cascades bornées.
- `tests/accounts.test.ts` : isolation réelle par HTTP, identifiants directs, invitations, permissions, accès IA/Openlegi effectifs, cache Euro-Office étranger, exports autorisés, sauvegardes concurrentes, révocation pendant conversion, changement de mot de passe concurrent, expiration et chiffrement persistant.
- `tests/office.test.ts` : callbacks JWT, contenu Word réel, restauration, suppression et sauvegarde obsolète en cours.
- `tests/e2e/file-boundary.spec.ts` : accès sans connexion aux fichiers privés, chemins directs/encodés, `/@fs/`, `?raw`, `?url`, `?import` et `?inline`.
- Tests navigateur existants : parcours des comptes, lecteur, changement d’espace, recherche Openlegi et véritable éditeur Euro-Office, export DOCX/PDF, dossiers et versions.

## Limites explicites

Ces scénarios ne certifient pas l’absence de toute vulnérabilité. [SQLCipher protège la base au repos](chiffrement.md). Une fois la base ouverte, le processus serveur peut en lire le contenu. Les requêtes directes du module `db`, réservé aux opérations internes de confiance, ne passent pas par les règles d’accès du stockage applicatif. Protégez aussi l’hôte, les moyens de déverrouillage, les exports et le [cache d’Euro-Office](office-storage.md).

Les capacités de téléchargement Euro-Office sont des secrets temporaires ; son serveur possède son propre cache. Les contrôles Peritumia ne peuvent pas retirer un document déjà téléchargé. Aucun fichier privé ne doit être placé dans `public/`, dont les fichiers sont destinés à la publication.

Le profil local reste lié à la boucle locale. Le [profil serveur](../serveur-cabinet.md) ajoute HTTPS, invitations SMTP, vérification d’adresse et récupération à usage unique ; la validation opérationnelle sur l’hébergement choisi reste à réaliser. Pour obtenir aussi une barrière d’isolation imposée par le moteur SQL, une migration vers un moteur proposant la RLS (avec un rôle applicatif qui ne la contourne pas) constituerait un chantier distinct.
