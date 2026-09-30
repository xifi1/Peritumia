# Signaler une vulnérabilité

Contact privé : **admin@peritumia.fr**, objet « Peritumia — sécurité ».

N’ouvrez pas d’issue publique pour une faille, un contournement d’accès ou un secret exposé. N’envoyez pas le secret lui-même, de base de données, de sauvegarde ou de pièce client. Indiquez plutôt :

- le commit ou la version concernée et le mode d’installation ;
- les étapes de reproduction avec des données fictives ;
- les rôles et espaces impliqués, le résultat attendu et le résultat observé ;
- l’impact estimé et, si disponible, une piste de correction ;
- un moyen de vous recontacter.

Le projet est maintenu à titre individuel : aucun délai de réponse ni niveau de service n’est garanti. La coordination de la correction et de sa divulgation se fait par échange privé. Ne publiez pas de preuve exploitante ni d’information permettant d’accéder à un tiers pendant cet échange.

## Versions et périmètre

La branche `main` est actuellement la seule branche suivie. Peritumia reste un pilote ; les anciennes révisions ne font pas l’objet d’un maintien de sécurité garanti. Installez les correctifs après sauvegarde, selon [le guide d’exploitation](docs/installation.md).

Les essais doivent viser votre propre installation isolée et des données fictives. L’autorisation ne s’étend pas aux services Openlegi, aux fournisseurs IA, à Vercel, à GitHub ni aux installations de tiers. Les problèmes propres aux dépendances peuvent être coordonnés avec leurs mainteneurs.

## Secret accidentellement publié

1. Révoquez ou renouvelez le credential auprès du service concerné. Supprimer une ligne Git ne suffit pas.
2. Recherchez son utilisation et les accès associés sans copier sa valeur dans un ticket ou un journal.
3. Coordonnez en privé le nettoyage de l’historique, des branches, artefacts et éventuels caches/forks. Une réécriture ne rend pas un credential à nouveau sûr.
4. Relancez les contrôles de secrets et documentez uniquement les références non sensibles de l’incident.

## Limites de l’installation actuelle

Le Compose local reste lié à la boucle locale. Le [profil serveur de cabinet](docs/serveur-cabinet.md) ajoute un proxy HTTPS, des cookies Secure, des inscriptions sur invitation, une vérification d’adresse et une récupération par e-mail. Il suppose que seul Caddy expose le service et remplace les en-têtes proxy ; ne publiez pas directement le port Express. Le MFA, le SSO, la supervision et un audit externe restent à organiser selon l’exploitation. SQLite n’a pas de RLS native ici ; les [contrôles d’accès](docs/security/access-control.md) sont appliqués par le serveur.

Les clés IA/Openlegi sont chiffrées, mais la clé de chiffrement est sur l’hôte. Les documents et les sauvegardes ne sont pas chiffrés par l’application. Euro-Office possède ses propres caches et journaux. Le mode temporaire ne supprime pas les obligations de conservation des fournisseurs externes.

Les scans de dépendances et de secrets complètent les tests ; leur réussite ne certifie pas l’absence de vulnérabilité. Les logs et rapports de scan susceptibles de révéler des identifiants doivent rester privés et expurgés.
